import {
  createAttachmentUploadInputSchema,
  createAttachmentUploadResultSchema,
  deleteAttachmentInputSchema,
  expenseAttachmentSchema,
  type AttachmentContentType,
  type CreateAttachmentUploadResult,
  type ExpenseAttachmentRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { randomBytes } from "node:crypto";
import { db, getReceiptBucket } from "../admin";
import {
  isTrustedRemoteFileUrl,
  sanitizeFileName,
  sha256Hex,
  verifyFileMagicBytes,
} from "../common/attachmentValidation";
import { parseInput } from "../common/auth";
import { authorizeExpenseWrite } from "./expenseAccess";
import { fetchReceipt } from "./fetchReceipt";
export * from "./expenseAccess";
const UPLOAD_SESSION_TTL_MS = 15 * 60 * 1000;

export async function executeCreateAttachmentUpload(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<CreateAttachmentUploadResult> {
  const input = parseInput(createAttachmentUploadInputSchema, args.rawInput);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const attachmentId = `att_${sha256Hex(`${args.actorUid}:${input.expenseId}:${input.uploadId}`).slice(0, 20)}`;

  return db.runTransaction(async (tx) => {
    const expenseRef = db.collection("expenses").doc(input.expenseId);
    const attRef = expenseRef.collection("attachments").doc(attachmentId);
    const existingAttSnap = await tx.get(attRef);

    const { expense, authorizedUids, actorName } = await authorizeExpenseWrite({
      tx,
      actorUid: args.actorUid,
      expenseId: input.expenseId,
    });

    const uploadToken = `bm_up_${randomBytes(24).toString("base64url")}`;
    const tokenRef = db.collection("attachmentUploadSessions").doc(sha256Hex(uploadToken));

    if (existingAttSnap.exists) {
      const existing = expenseAttachmentSchema.parse(existingAttSnap.data());
      if (existing.status === "pending") {
        tx.set(tokenRef, {
          uid: args.actorUid,
          expenseId: expense.expenseId,
          attachmentId: existing.attachmentId,
          contentType: existing.contentType,
          sizeBytes: existing.sizeBytes,
          consumed: false,
          expiresAtMs: nowMs + UPLOAD_SESSION_TTL_MS,
          createdAt: nowIso,
        });
      }
      return createAttachmentUploadResultSchema.parse({
        attachment: existing,
        uploadToken,
        uploadPath: "/api/attachments/upload",
        replayed: true,
      });
    }

    const cleanName = sanitizeFileName(input.fileName);
    const storagePath = `receipts/${expense.expenseId}/${attachmentId}`;
    const attachment = expenseAttachmentSchema.parse({
      attachmentId,
      expenseId: expense.expenseId,
      scopeType: expense.scopeType,
      groupId: expense.groupId,
      storagePath,
      fileName: cleanName,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      status: "pending",
      uploadedBy: args.actorUid,
      uploadedByName: actorName,
      isDeletedUploader: false,
      authorizedUids,
      uploadId: input.uploadId,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    tx.set(attRef, attachment);
    tx.set(tokenRef, {
      uid: args.actorUid,
      expenseId: expense.expenseId,
      attachmentId,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      consumed: false,
      expiresAtMs: nowMs + UPLOAD_SESSION_TTL_MS,
      createdAt: nowIso,
    });

    return createAttachmentUploadResultSchema.parse({
      attachment,
      uploadToken,
      uploadPath: "/api/attachments/upload",
      replayed: false,
    });
  });
}

export async function commitAttachmentBytes(args: {
  uid: string;
  uploadToken: string;
  bytes: Buffer;
  contentType?: string;
}): Promise<ExpenseAttachmentRecord> {
  const tokenHash = sha256Hex(args.uploadToken);
  const sessionRef = db.collection("attachmentUploadSessions").doc(tokenHash);
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) {
    throw new HttpsError("not-found", "Upload session not found.");
  }
  const session = sessionSnap.data() as Record<string, unknown>;
  if (session.uid !== args.uid) {
    throw new HttpsError("permission-denied", "Upload session belongs to another user.");
  }
  if (session.consumed === true) {
    throw new HttpsError("failed-precondition", "Upload session was already completed.");
  }
  if (typeof session.expiresAtMs !== "number" || session.expiresAtMs <= Date.now()) {
    throw new HttpsError("deadline-exceeded", "Upload link has expired.");
  }

  const expectedType = session.contentType as AttachmentContentType;
  if (args.contentType && args.contentType.split(";")[0]?.trim().toLowerCase() !== expectedType) {
    throw new HttpsError("invalid-argument", `Expected ${expectedType} file content.`);
  }
  if (session.sizeBytes !== args.bytes.length || !verifyFileMagicBytes(args.bytes, expectedType)) {
    throw new HttpsError(
      "invalid-argument",
      "Uploaded file failed format or size validation (max 10 MB image or PDF).",
    );
  }

  const expenseId = String(session.expenseId);
  const attachmentId = String(session.attachmentId);

  // Recheck permissions and archive state right before persisting bytes.
  await db.runTransaction(async (tx) => {
    await authorizeExpenseWrite({ tx, actorUid: args.uid, expenseId });
  });

  const attRef = db.collection("expenses").doc(expenseId).collection("attachments").doc(attachmentId);
  const attSnap = await attRef.get();
  if (!attSnap.exists) {
    throw new HttpsError("not-found", "Attachment record not found.");
  }
  const existing = expenseAttachmentSchema.parse(attSnap.data());

  const bucket = getReceiptBucket();
  if (
    existing.status !== "pending" ||
    existing.uploadedBy !== args.uid ||
    existing.contentType !== expectedType
  )
    throw new HttpsError("failed-precondition", "Upload is no longer pending.");
  // Concurrent sessions must never overwrite an already published file.
  const storagePath = existing.storagePath + "-" + randomBytes(16).toString("hex");
  const file = bucket.file(storagePath);
  await file.save(args.bytes, {
    contentType: existing.contentType,
    resumable: false,
    metadata: {
      metadata: {
        expenseId,
        attachmentId,
        uploadedBy: args.uid,
      },
    },
  });

  const nowIso = new Date().toISOString();
  try {
    return await db.runTransaction(async (tx) => {
      const { authorizedUids } = await authorizeExpenseWrite({ tx, actorUid: args.uid, expenseId });
      const [current, token] = await Promise.all([tx.get(attRef), tx.get(sessionRef)]);
      if (
        !token.exists ||
        token.get("consumed") !== false ||
        token.get("expiresAtMs") <= Date.now() ||
        !current.exists ||
        current.get("status") !== "pending" ||
        current.get("createdAt") !== existing.createdAt
      )
        throw new HttpsError("failed-precondition", "Upload expired or no longer pending.");
      const updated = expenseAttachmentSchema.parse({
        ...current.data(),
        authorizedUids,
        storagePath,
        status: "ready",
        sizeBytes: args.bytes.length,
        updatedAt: nowIso,
      });
      tx.set(attRef, updated);
      tx.update(sessionRef, { consumed: true, consumedAt: nowIso });
      return updated;
    });
  } catch (error) {
    // A commit may have succeeded despite an interrupted response.
    const published = await attRef.get();
    if (published.get("storagePath") !== storagePath) await file.delete({ ignoreNotFound: true });
    throw error;
  }
}

export async function ingestTrustedFileReference(args: {
  actorUid: string;
  expenseId: string;
  fileName: string;
  contentType: AttachmentContentType;
  fileUrl: string;
  uploadId: string;
}): Promise<ExpenseAttachmentRecord> {
  if (!isTrustedRemoteFileUrl(args.fileUrl)) {
    throw new HttpsError(
      "invalid-argument",
      "Untrusted file source URL. Use a supported assistant file parameter or the BillMates upload link.",
    );
  }
  const bytes = await fetchReceipt(args.fileUrl);
  if (!verifyFileMagicBytes(bytes, args.contentType)) {
    throw new HttpsError(
      "invalid-argument",
      "Referenced file failed format or size validation (max 10 MB image or PDF).",
    );
  }
  const session = await executeCreateAttachmentUpload({
    actorUid: args.actorUid,
    rawInput: {
      expenseId: args.expenseId,
      fileName: args.fileName,
      contentType: args.contentType,
      sizeBytes: bytes.length,
      uploadId: args.uploadId,
    },
  });
  if (session.attachment.status === "ready") {
    return session.attachment;
  }
  return commitAttachmentBytes({
    uid: args.actorUid,
    uploadToken: session.uploadToken,
    bytes,
    contentType: args.contentType,
  });
}

export async function executeDeleteAttachment(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<{ deleted: true; attachmentId: string }> {
  const input = parseInput(deleteAttachmentInputSchema, args.rawInput);

  const storagePath = await db.runTransaction(async (tx) => {
    const attRef = db
      .collection("expenses")
      .doc(input.expenseId)
      .collection("attachments")
      .doc(input.attachmentId);
    const attSnap = await tx.get(attRef);
    await authorizeExpenseWrite({
      tx,
      actorUid: args.actorUid,
      expenseId: input.expenseId,
    });
    if (!attSnap.exists) {
      throw new HttpsError("not-found", "Attachment not found.");
    }
    const att = expenseAttachmentSchema.parse(attSnap.data());
    tx.delete(attRef);
    return att.storagePath;
  });

  await getReceiptBucket()
    .file(storagePath)
    .delete({ ignoreNotFound: true })
    .catch(() => undefined);

  return { deleted: true, attachmentId: input.attachmentId };
}
