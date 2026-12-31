import { db, getReceiptBucket } from "../admin";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const ATTACHED_RECEIPT_GRACE_MS = 7 * DAY_MS;
const UPLOAD_SESSION_GRACE_MS = HOUR_MS;
const PENDING_ATTACHMENT_TTL_MS = DAY_MS;
const BATCH_SIZE = 100;
const MAX_BATCHES = 5;

export interface UploadCleanupSummary {
  expiredStagedReceipts: number;
  attachedStagedReceipts: number;
  expiredUploadSessions: number;
  abandonedPendingAttachments: number;
}

export async function cleanupAbandonedUploads(nowMs: number = Date.now()): Promise<UploadCleanupSummary> {
  const bucket = getReceiptBucket();
  let expiredStagedReceipts = 0;
  let attachedStagedReceipts = 0;
  let expiredUploadSessions = 0;
  let abandonedPendingAttachments = 0;

  // 1. Expired staged receipts (status == "ready" and past 24h expiresAtMs)
  for (let i = 0; i < MAX_BATCHES; i += 1) {
    const snap = await db
      .collection("stagedReceipts")
      .where("status", "==", "ready")
      .where("expiresAtMs", "<=", nowMs)
      .limit(BATCH_SIZE)
      .get();
    if (snap.empty) break;

    const batch = db.batch();
    for (const doc of snap.docs) {
      const storagePath = doc.get("storagePath");
      if (typeof storagePath === "string" && storagePath.startsWith("stagedReceipts/")) {
        await bucket.file(storagePath).delete({ ignoreNotFound: true });
      }
      batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
    }
    await batch.commit();
    expiredStagedReceipts += snap.size;
    if (snap.size < BATCH_SIZE) break;
  }

  // 2. Already-attached staged receipt metadata past 7-day grace window
  const attachedCutoffIso = new Date(nowMs - ATTACHED_RECEIPT_GRACE_MS).toISOString();
  for (let i = 0; i < MAX_BATCHES; i += 1) {
    const snap = await db
      .collection("stagedReceipts")
      .where("status", "==", "attached")
      .where("updatedAt", "<", attachedCutoffIso)
      .limit(BATCH_SIZE)
      .get();
    if (snap.empty) break;

    const batch = db.batch();
    for (const doc of snap.docs) batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
    await batch.commit();
    attachedStagedReceipts += snap.size;
    if (snap.size < BATCH_SIZE) break;
  }

  // 3. Expired attachment upload sessions (1h grace past 15-min TTL)
  const sessionCutoffMs = nowMs - UPLOAD_SESSION_GRACE_MS;
  for (let i = 0; i < MAX_BATCHES; i += 1) {
    const snap = await db
      .collection("attachmentUploadSessions")
      .where("expiresAtMs", "<=", sessionCutoffMs)
      .limit(BATCH_SIZE)
      .get();
    if (snap.empty) break;

    const batch = db.batch();
    for (const doc of snap.docs) batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
    await batch.commit();
    expiredUploadSessions += snap.size;
    if (snap.size < BATCH_SIZE) break;
  }

  // 4. Abandoned pending attachment docs older than 24h
  const pendingCutoffIso = new Date(nowMs - PENDING_ATTACHMENT_TTL_MS).toISOString();
  const pending = db.collectionGroup("attachments")
    .where("status", "==", "pending")
    .where("createdAt", "<", pendingCutoffIso)
    .orderBy("createdAt")
    .limit(BATCH_SIZE);
  let page = pending;
  for (let i = 0; i < MAX_BATCHES; i += 1) {
    const snap = await page.get();
    if (snap.empty) break;

    const batch = db.batch();
    // Pending records have no published object. Finalization uses a unique
    // suffix and checks the record again. Never delete a newly ready attachment.
    const abandoned = snap.docs.filter((doc) => {
      const renewal = doc.get("lastUploadSessionAt");
      return !renewal || renewal < pendingCutoffIso;
    });
    for (const doc of abandoned) batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
    if (abandoned.length) await batch.commit();
    abandonedPendingAttachments += abandoned.length;
    if (snap.size < BATCH_SIZE) break;
    page = pending.startAfter(snap.docs.at(-1)!);
  }

  return {
    expiredStagedReceipts,
    attachedStagedReceipts,
    expiredUploadSessions,
    abandonedPendingAttachments,
  };
}
