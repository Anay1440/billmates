import {
  expenseAttachmentSchema,
  stagedReceiptSchema,
  type AttachmentContentType,
  type ExpenseAttachmentRecord,
  type StagedReceiptRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { randomUUID } from "node:crypto";
import { db, getReceiptBucket } from "../admin";
import { authorizeExpenseWrite, commitAttachmentBytes, executeCreateAttachmentUpload } from "./attachmentOps";
import { decodeBase64Attachment, sanitizeFileName, sha256Hex } from "../common/attachmentValidation";
import { assertAccountNotClosing } from "../common/auth";

const STAGED_RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;

export async function executeStageReceipt(args: {
  actorUid: string;
  grantId?: string | null;
  fileName: string;
  contentType?: AttachmentContentType;
  dataBase64: string;
  uploadId?: string;
}): Promise<{ receipt: StagedReceiptRecord; replayed: boolean }> {
  const userSnap = await db.collection("users").doc(args.actorUid).get();
  if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
    throw new HttpsError("failed-precondition", "Complete onboarding before uploading receipts.");
  }
  assertAccountNotClosing(userSnap.data() as Record<string, unknown>);

  const decoded = decodeBase64Attachment(args.dataBase64, args.contentType);
  if (!decoded.ok) {
    throw new HttpsError("invalid-argument", decoded.message);
  }

  const uploadId = args.uploadId ?? randomUUID();
  const receiptId = `rcpt_${sha256Hex(`${args.actorUid}:${uploadId}`).slice(0, 20)}`;
  const receiptRef = db.collection("stagedReceipts").doc(receiptId);

  const existingSnap = await receiptRef.get();
  if (existingSnap.exists) {
    const existing = stagedReceiptSchema.parse(existingSnap.data());
    if (existing.uploadedBy !== args.actorUid) {
      throw new HttpsError("permission-denied", "Receipt belongs to another user.");
    }
    return { receipt: existing, replayed: true };
  }

  const cleanName = sanitizeFileName(args.fileName);
  const storagePath = `stagedReceipts/${args.actorUid}/${receiptId}`;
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

  await receiptRef.set(receipt);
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
    throw new HttpsError("permission-denied", "You cannot attach another user's uploaded receipt.");
  }
  if (staged.grantId && args.grantId && staged.grantId !== args.grantId) {
    throw new HttpsError(
      "permission-denied",
      "This uploaded receipt belongs to a different assistant connection.",
    );
  }

  if (staged.status === "attached") {
    if (staged.attachedExpenseId === args.expenseId && staged.attachedAttachmentId) {
      const existingAttSnap = await db
        .collection("expenses")
        .doc(args.expenseId)
        .collection("attachments")
        .doc(staged.attachedAttachmentId)
        .get();
      if (existingAttSnap.exists) {
        return expenseAttachmentSchema.parse(existingAttSnap.data());
      }
    }
    throw new HttpsError(
      "failed-precondition",
      `Receipt "${args.receiptId}" is already attached to another expense.`,
    );
  }

  if (staged.expiresAtMs <= Date.now()) {
    throw new HttpsError(
      "deadline-exceeded",
      `Uploaded receipt "${args.receiptId}" has expired. Please upload it again.`,
    );
  }

  const effectiveUploadId = args.uploadId ?? staged.uploadId;
  const attachmentId = `att_${sha256Hex(`${args.actorUid}:${args.expenseId}:${effectiveUploadId}`).slice(0, 20)}`;
  const destStoragePath = `receipts/${args.expenseId}/${attachmentId}`;

  // Validate expense permissions and archive state before copying bytes.
  const precheck = await db.runTransaction(async (tx) => {
    const { expense, authorizedUids, actorName } = await authorizeExpenseWrite({
      tx,
      actorUid: args.actorUid,
      expenseId: args.expenseId,
    });
    return { expense, authorizedUids, actorName };
  });

  const bucket = getReceiptBucket();
  let bytes: Buffer;
  try {
    const [downloaded] = await bucket.file(staged.storagePath).download();
    bytes = downloaded;
  } catch {
    throw new HttpsError("not-found", `Uploaded receipt file "${args.receiptId}" is missing from storage.`);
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
  const cleanName = args.fileName ? sanitizeFileName(args.fileName) : staged.fileName;

  const attachment = await db.runTransaction(async (tx) => {
    const freshReceiptSnap = await tx.get(receiptRef);
    if (!freshReceiptSnap.exists) {
      throw new HttpsError("not-found", "Uploaded receipt was removed.");
    }
    const freshStaged = stagedReceiptSchema.parse(freshReceiptSnap.data());
    if (freshStaged.status === "attached") {
      if (freshStaged.attachedExpenseId === args.expenseId && freshStaged.attachedAttachmentId) {
        const existingAttSnap = await tx.get(
          db
            .collection("expenses")
            .doc(args.expenseId)
            .collection("attachments")
            .doc(freshStaged.attachedAttachmentId),
        );
        if (existingAttSnap.exists) {
          return expenseAttachmentSchema.parse(existingAttSnap.data());
        }
      }
      throw new HttpsError(
        "failed-precondition",
        `Receipt "${args.receiptId}" is already attached to another expense.`,
      );
    }

    const { expense, authorizedUids, actorName } = await authorizeExpenseWrite({
      tx,
      actorUid: args.actorUid,
      expenseId: args.expenseId,
    });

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
      uploadedByName: actorName ?? precheck.actorName,
      isDeletedUploader: false,
      authorizedUids,
      uploadId: effectiveUploadId,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    tx.set(
      db.collection("expenses").doc(expense.expenseId).collection("attachments").doc(attachmentId),
      record,
    );
    tx.update(receiptRef, {
      status: "attached",
      attachedExpenseId: expense.expenseId,
      attachedAttachmentId: attachmentId,
      updatedAt: nowIso,
    });
    return record;
  });

  await bucket
    .file(staged.storagePath)
    .delete({ ignoreNotFound: true })
    .catch(() => undefined);

  return attachment;
}

export async function ingestInlineBase64Attachment(args: {
  actorUid: string;
  expenseId: string;
  fileName: string;
  contentType?: AttachmentContentType;
  dataBase64: string;
  uploadId: string;
}): Promise<ExpenseAttachmentRecord> {
  const decoded = decodeBase64Attachment(args.dataBase64, args.contentType);
  if (!decoded.ok) {
    throw new HttpsError("invalid-argument", decoded.message);
  }
  const session = await executeCreateAttachmentUpload({
    actorUid: args.actorUid,
    rawInput: {
      expenseId: args.expenseId,
      fileName: args.fileName,
      contentType: decoded.contentType,
      sizeBytes: decoded.bytes.length,
      uploadId: args.uploadId,
    },
  });
  if (session.attachment.status === "ready") {
    return session.attachment;
  }
  return commitAttachmentBytes({
    uid: args.actorUid,
    uploadToken: session.uploadToken,
    bytes: decoded.bytes,
    contentType: decoded.contentType,
  });
}
