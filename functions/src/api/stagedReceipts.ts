import {
  expenseAttachmentSchema,
  stagedReceiptSchema,
  type AttachmentContentType,
  type ExpenseAttachmentRecord,
  type StagedReceiptRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { ReceiptError } from "../common/receiptErrors";
import { fetchReceipt } from "./fetchReceipt";
import { randomUUID } from "node:crypto";
import { db, getReceiptBucket } from "../admin";
import { describeUrlForLog, errorInfo, logger } from "../common/logger";
import { authorizeExpenseWrite } from "./attachmentOps";
import {
  decodeBase64Attachment,
  sanitizeFileName,
  sha256Hex,
} from "../common/attachmentValidation";
import { assertAccountNotClosing } from "../common/auth";

const STAGED_RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;

export async function executeStageReceipt(args: {
  actorUid: string;
  grantId?: string | null;
  fileName: string;
  contentType?: AttachmentContentType;
  dataBase64?: string;
  fileUrl?: string;
  fileMimeType?: string;
  uploadId?: string;
}): Promise<{ receipt: StagedReceiptRecord; replayed: boolean }> {
  const userSnap = await db.collection("users").doc(args.actorUid).get();
  if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
    throw new HttpsError(
      "failed-precondition",
      "Complete onboarding before uploading receipts.",
    );
  }
  assertAccountNotClosing(userSnap.data() as Record<string, unknown>);

  const uploadId = args.uploadId ?? randomUUID();
  const receiptId = `rcpt_${sha256Hex(`${args.actorUid}:${uploadId}`).slice(0, 20)}`;
  const receiptRef = db.collection("stagedReceipts").doc(receiptId);

  const existingSnap = await receiptRef.get();
  function replay(data: unknown) {
    const existing = stagedReceiptSchema.parse(data);
    if (
      existing.uploadedBy !== args.actorUid ||
      existing.grantId !== (args.grantId ?? null)
    ) {
      throw new HttpsError(
        "permission-denied",
        "Receipt belongs to another user.",
      );
    }
    if (existing.expiresAtMs <= Date.now())
      throw new HttpsError(
        "deadline-exceeded",
        "Staged receipt expired. Upload again with a new uploadId.",
      );
    return { receipt: existing, replayed: true };
  }

  if (existingSnap.exists) {
    logger.info("executeStageReceipt: replaying existing staged receipt", {
      actorUid: args.actorUid,
      grantId: args.grantId ?? null,
      receiptId,
    });
    return replay(existingSnap.data());
  }
  const sourceUrlInfo = args.fileUrl ? describeUrlForLog(args.fileUrl) : null;
  logger.info("executeStageReceipt: staging receipt", {
    actorUid: args.actorUid,
    grantId: args.grantId ?? null,
    receiptId,
    source: args.fileUrl ? "remote_url" : "inline_base64",
    fileName: args.fileName,
    url: sourceUrlInfo,
    host: sourceUrlInfo?.host ?? null,
    hostname: sourceUrlInfo?.hostname ?? null,
    declaredType: args.fileMimeType ?? args.contentType ?? null,
  });
  const decoded = args.fileUrl
    ? {
        ok: true as const,
        ...(await fetchReceipt(
          args.fileUrl,
          args.fileMimeType ?? args.contentType,
        )),
      }
    : decodeBase64Attachment(args.dataBase64 ?? "", args.contentType);
  if (!decoded.ok)
    throw new ReceiptError(
      decoded.tooLarge ? "FILE_TOO_LARGE" : "INVALID_FILE_FORMAT",
      decoded.message,
    );
  const cleanName = sanitizeFileName(args.fileName);
  const storagePath = `stagedReceipts/${args.actorUid}/${receiptId}-${randomUUID()}`;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  await getReceiptBucket()
    .file(storagePath)
    .save(decoded.bytes, {
      contentType: decoded.contentType,
      resumable: false,
      metadata: {
        metadata: {
          receiptId,
          uploadedBy: args.actorUid,
          ...(args.grantId ? { grantId: args.grantId } : {}),
        },
      },
    });

  const receipt = stagedReceiptSchema.parse({
    receiptId,
    uploadedBy: args.actorUid,
    grantId: args.grantId ?? null,
    storagePath,
    fileName: cleanName,
    contentType: decoded.contentType,
    sizeBytes: decoded.bytes.length,
    status: "ready",
    attachedExpenseId: null,
    attachedAttachmentId: null,
    uploadId,
    expiresAtMs: nowMs + STAGED_RECEIPT_TTL_MS,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  // Concurrent retries must not overwrite bytes already returned to another caller.
  try {
    await receiptRef.create(receipt);
  } catch (error) {
    const published = await receiptRef.get();
    if (published.get("storagePath") !== storagePath) {
      await getReceiptBucket()
        .file(storagePath)
        .delete({ ignoreNotFound: true });
    }
    if (published.exists) return replay(published.data());
    logger.error("executeStageReceipt: failed to create receipt record", {
      actorUid: args.actorUid,
      receiptId,
      error: errorInfo(error),
    });
    throw error;
  }
  logger.info("executeStageReceipt: staged receipt created", {
    actorUid: args.actorUid,
    grantId: args.grantId ?? null,
    receiptId,
    contentType: receipt.contentType,
    sizeBytes: receipt.sizeBytes,
  });
  return { receipt, replayed: false };
}

export async function attachStagedReceipt(args: {
  actorUid: string;
  grantId?: string | null;
  expenseId: string;
  receiptId: string;
  fileName?: string;
  uploadId?: string;
}): Promise<ExpenseAttachmentRecord> {
  const receiptRef = db.collection("stagedReceipts").doc(args.receiptId);
  const receiptSnap = await receiptRef.get();
  if (!receiptSnap.exists) {
    throw new HttpsError(
      "not-found",
      `Uploaded receipt "${args.receiptId}" was not found. Call upload_receipt first.`,
    );
  }
  const staged = stagedReceiptSchema.parse(receiptSnap.data());

  if (staged.uploadedBy !== args.actorUid) {
    throw new HttpsError(
      "permission-denied",
      "You cannot attach another user's uploaded receipt.",
    );
  }
  if (staged.grantId && args.grantId && staged.grantId !== args.grantId) {
    throw new HttpsError(
      "permission-denied",
      "This uploaded receipt belongs to a different assistant connection.",
    );
  }

  const attachments = db
    .collection("expenses")
    .doc(args.expenseId)
    .collection("attachments");
  async function replayAttachment(
    record: StagedReceiptRecord,
    tx: FirebaseFirestore.Transaction,
  ) {
    if (
      record.attachedExpenseId === args.expenseId &&
      record.attachedAttachmentId
    ) {
      const existing = await tx.get(
        attachments.doc(record.attachedAttachmentId),
      );
      if (existing.exists)
        return expenseAttachmentSchema.parse(existing.data());
    }
    throw new HttpsError(
      "failed-precondition",
      "Receipt already used. Upload a fresh copy.",
    );
  }
  if (staged.status === "attached") {
    return db.runTransaction(async (tx) => {
      await authorizeExpenseWrite({
        tx,
        actorUid: args.actorUid,
        expenseId: args.expenseId,
      });
      return replayAttachment(staged, tx);
    });
  }

  if (staged.expiresAtMs <= Date.now()) {
    throw new HttpsError(
      "deadline-exceeded",
      `Uploaded receipt "${args.receiptId}" has expired. Please upload it again.`,
    );
  }

  const effectiveUploadId = args.uploadId ?? staged.uploadId;
  const attachmentId = `att_${sha256Hex(`${args.actorUid}:${args.expenseId}:${effectiveUploadId}`).slice(0, 20)}`;
  const destStoragePath = `receipts/${args.expenseId}/${attachmentId}-${randomUUID()}`;
  const target = attachments.doc(attachmentId);

  // Validate expense permissions and archive state before copying bytes.
  await db.runTransaction(async (tx) => {
    await authorizeExpenseWrite({
      tx,
      actorUid: args.actorUid,
      expenseId: args.expenseId,
    });
    if ((await tx.get(target)).exists)
      throw new HttpsError(
        "already-exists",
        "Upload ID already in use. Choose a new uploadId.",
      );
  });

  const bucket = getReceiptBucket();
  let bytes: Buffer;
  try {
    const [downloaded] = await bucket.file(staged.storagePath).download();
    bytes = downloaded;
  } catch {
    throw new HttpsError(
      "not-found",
      `Uploaded receipt file "${args.receiptId}" is missing from storage.`,
    );
  }

  await bucket.file(destStoragePath).save(bytes, {
    contentType: staged.contentType,
    resumable: false,
    metadata: {
      metadata: {
        expenseId: args.expenseId,
        attachmentId,
        uploadedBy: args.actorUid,
        sourceReceiptId: staged.receiptId,
      },
    },
  });

  const nowIso = new Date().toISOString();
  const cleanName = args.fileName
    ? sanitizeFileName(args.fileName)
    : staged.fileName;

  const attachment = await db
    .runTransaction(async (tx) => {
      const freshReceiptSnap = await tx.get(receiptRef);
      if (!freshReceiptSnap.exists) {
        throw new HttpsError("not-found", "Uploaded receipt was removed.");
      }
      const freshStaged = stagedReceiptSchema.parse(freshReceiptSnap.data());
      const { expense, authorizedUids, actorName } =
        await authorizeExpenseWrite({
          tx,
          actorUid: args.actorUid,
          expenseId: args.expenseId,
        });

      if (freshStaged.status === "attached")
        return replayAttachment(freshStaged, tx);
      if (freshStaged.expiresAtMs <= Date.now())
        throw new HttpsError("deadline-exceeded", "Staged receipt expired.");
      const record = expenseAttachmentSchema.parse({
        attachmentId,
        expenseId: expense.expenseId,
        scopeType: expense.scopeType,
        groupId: expense.groupId,
        storagePath: destStoragePath,
        fileName: cleanName,
        contentType: staged.contentType,
        sizeBytes: bytes.length,
        status: "ready",
        uploadedBy: args.actorUid,
        uploadedByName: actorName,
        isDeletedUploader: false,
        authorizedUids,
        uploadId: effectiveUploadId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      tx.create(target, record);
      tx.update(receiptRef, {
        status: "attached",
        attachedExpenseId: expense.expenseId,
        attachedAttachmentId: attachmentId,
        updatedAt: nowIso,
      });
      return record;
    })
    .catch(async (error: unknown) => {
      const published = await target.get();
      if (published.get("storagePath") !== destStoragePath)
        await bucket.file(destStoragePath).delete({ ignoreNotFound: true });
      throw error;
    });
  if (attachment.storagePath !== destStoragePath)
    await bucket.file(destStoragePath).delete({ ignoreNotFound: true });

  await bucket
    .file(staged.storagePath)
    .delete({ ignoreNotFound: true })
    .catch(() => undefined);

  return attachment;
}
