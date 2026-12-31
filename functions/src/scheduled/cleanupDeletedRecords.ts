import { db, getReceiptBucket } from "../admin";
import { logLedgerChange } from "../common/ledgerChanges";
import { deleteAvatarObject } from "../common/avatarStorage";

const DAY_MS = 24 * 60 * 60 * 1000;
export const DELETED_RECORD_RETENTION_MS = 90 * DAY_MS;
const EXPENSE_BATCH_SIZE = 50;
const SETTLEMENT_BATCH_SIZE = 100;
const MAX_GROUPS_PER_RUN = 5;
const GROUP_CHILD_BATCH_SIZE = 100;

export interface DeletedRecordsCleanupSummary {
  purgedExpenses: number;
  purgedSettlements: number;
  purgedGroups: number;
  deletedReceiptObjects: number;
}

// Commit the removal and a durable cleanup task together. An undo or any
// other edit since selection invalidates the entire batch before any file is touched.
const pending = () => db.collection("expenseCleanupTasks");

function invalidateHistory(
  batch: FirebaseFirestore.WriteBatch,
  doc: FirebaseFirestore.QueryDocumentSnapshot,
  touched?: Set<string>,
) {
  const key = doc.ref.parent.id === "expenses" ? "expenseId" : "settlementId";
  logLedgerChange(batch, {
    [key]: doc.id,
    groupId: doc.get("groupId") ?? null,
    scopeType: doc.get("scopeType") ?? null,
    authorizedUids: doc.get("authorizedUids") ?? [],
  }, [], touched);
}

export async function queueExpenseRemoval(doc: FirebaseFirestore.QueryDocumentSnapshot, groupPurge = false) {
  const batch = db.batch();
  batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
  if (!groupPurge) invalidateHistory(batch, doc);
  batch.set(pending().doc(doc.id), { queuedAt: new Date().toISOString() });
  try {
    await batch.commit();
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 9) return false; // FAILED_PRECONDITION
    throw error;
  }
}

async function drainExpenseTasks(bucket: ReturnType<typeof getReceiptBucket>) {
  let deletedFiles = 0;
  const tasks = await pending().orderBy("queuedAt").limit(175).get();
  for (const task of tasks.docs) {
    const expense = db.collection("expenses").doc(task.id);
    const pages = await Promise.all(["revisions", "comments", "attachments"].map(
      (name) => expense.collection(name).limit(GROUP_CHILD_BATCH_SIZE).get(),
    ));
    const batch = db.batch();
    for (const page of pages) {
      for (const child of page.docs) {
        const path = child.get("storagePath");
        if (child.ref.parent.id === "attachments" && typeof path === "string" &&
            path.startsWith(`receipts/${task.id}/`)) {
          await bucket.file(path).delete({ ignoreNotFound: true });
          deletedFiles++;
        }
        batch.delete(child.ref);
      }
    }
    if (pages.every((page) => page.size < GROUP_CHILD_BATCH_SIZE)) batch.delete(task.ref);
    await batch.commit();
  }
  return deletedFiles;
}

async function deleteCollectionByGroup(
  collectionName: string,
  groupId: string,
  limit: number,
  onDoc?: (doc: FirebaseFirestore.QueryDocumentSnapshot) => Promise<void>,
): Promise<boolean> {
  const snap = await db
    .collection(collectionName)
    .where("groupId", "==", groupId)
    .limit(limit)
    .get();
  if (snap.empty) return true;

  if (onDoc) {
    for (const doc of snap.docs) {
      await onDoc(doc);
    }
  } else {
    const batch = db.batch();
    for (const doc of snap.docs) batch.delete(doc.ref);
    await batch.commit();
  }
  return snap.size < limit;
}

export async function cleanupDeletedRecords(
  nowMs: number = Date.now(),
): Promise<DeletedRecordsCleanupSummary> {
  const bucket = getReceiptBucket();
  const cutoffIso = new Date(nowMs - DELETED_RECORD_RETENTION_MS).toISOString();
  let purgedExpenses = 0;
  let purgedSettlements = 0;
  let purgedGroups = 0;

  // 1. Soft-deleted expenses past 90-day retention
  const expSnap = await db
    .collection("expenses")
    .where("status", "==", "deleted")
    .where("deletedAt", "<", cutoffIso)
    .limit(EXPENSE_BATCH_SIZE)
    .get();
  for (const expDoc of expSnap.docs) {
    if (await queueExpenseRemoval(expDoc)) purgedExpenses += 1;
  }

  // 2. Soft-deleted settlements past 90-day retention
  for (let i = 0; i < 3; i += 1) {
    const setSnap = await db
      .collection("settlements")
      .where("status", "==", "deleted")
      .where("deletedAt", "<", cutoffIso)
      .limit(SETTLEMENT_BATCH_SIZE)
      .get();
    if (setSnap.empty) break;

    const batch = db.batch();
    const touched = new Set<string>();
    for (const doc of setSnap.docs) {
      batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
      invalidateHistory(batch, doc, touched);
    }
    await batch.commit();
    purgedSettlements += setSnap.size;
    if (setSnap.size < SETTLEMENT_BATCH_SIZE) break;
  }

  // 3. Groups marked purgeRequestedAt with zero remaining memberUids/activeMemberUids
  const groupSnap = await db
    .collection("groups")
    .where("purgeRequestedAt", ">", "")
    .limit(MAX_GROUPS_PER_RUN)
    .get();
  for (const gDoc of groupSnap.docs) {
    const memberUids = gDoc.get("memberUids");
    const activeUids = gDoc.get("activeMemberUids");
    if (gDoc.get("archived") !== true || !Array.isArray(memberUids) || memberUids.length ||
        !Array.isArray(activeUids) || activeUids.length) continue;

    // A stale summary must never wipe a registered member's ledger.
    const roster = await gDoc.ref.collection("members")
      .where("status", "==", "active").where("kind", "==", "user").limit(1).get();
    if (!roster.empty) continue;

    const groupId = gDoc.id;
    let skippedExpense = false;
    const expDone = await deleteCollectionByGroup("expenses", groupId, 25, async (doc) => {
      if (!(await queueExpenseRemoval(doc, true))) skippedExpense = true;
    });
    if (skippedExpense) continue;
    const setDone = await deleteCollectionByGroup("settlements", groupId, GROUP_CHILD_BATCH_SIZE);
    const balDone = await deleteCollectionByGroup("balances", groupId, GROUP_CHILD_BATCH_SIZE);
    const pairDone = await deleteCollectionByGroup("pairBalances", groupId, GROUP_CHILD_BATCH_SIZE);
    const recDone = await deleteCollectionByGroup("recurringExpenses", groupId, GROUP_CHILD_BATCH_SIZE);
    const invDone = await deleteCollectionByGroup("invitations", groupId, GROUP_CHILD_BATCH_SIZE);
    const actDone = await deleteCollectionByGroup("importActivity", groupId, GROUP_CHILD_BATCH_SIZE);

    const jobsDone = await deleteCollectionByGroup("importJobs", groupId, GROUP_CHILD_BATCH_SIZE);
    if (!jobsDone || !expDone || !setDone || !balDone || !pairDone || !recDone || !invDone || !actDone) {
      // Finish remaining child batches on the next run.
      continue;
    }

    await deleteAvatarObject(gDoc.get("avatarStoragePath"), bucket);
    const members = await gDoc.ref.collection("members").limit(GROUP_CHILD_BATCH_SIZE).get();
    const batch = db.batch();
    for (const member of members.docs) batch.delete(member.ref);
    if (members.size === GROUP_CHILD_BATCH_SIZE) {
      await batch.commit();
      continue;
    }
    batch.delete(db.collection("ledgerHeads").doc(groupId));
    batch.delete(gDoc.ref, { lastUpdateTime: gDoc.updateTime });
    await batch.commit();
    purgedGroups += 1;
  }

  return {
    purgedExpenses,
    purgedSettlements,
    purgedGroups,
    deletedReceiptObjects: await drainExpenseTasks(bucket),
  };
}
