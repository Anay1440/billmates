import { ledgerSyncInput, type LedgerSyncPage } from "@billmates/schemas";
import { FieldPath, Timestamp } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { db } from "../admin";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";
import * as logger from "firebase-functions/logger";
import { verifyLedgers } from "../scheduled/verifyLedgers";
import { maybeRunDailyCleanup } from "../scheduled/cleanup";
import { feedKey } from "../common/ledgerChanges";

const DAY = 86400;
const PAGE = 100;
const checkpoint = (time: Timestamp) => ({ seconds: time.seconds, nanos: time.nanoseconds });

export async function readLedgerChanges(uid: string, raw: unknown): Promise<LedgerSyncPage> {
  const { groupId, active, kind, cursor } = parseInput(ledgerSyncInput, raw);
  const gid = kind === "group" ? groupId! : null;
  const [user, group] = await Promise.all([
    db.collection("users").doc(uid).get(),
    gid ? db.collection("groups").doc(gid).get() : null,
  ]);
  assertAccountNotClosing(user.data());
  if (!user.exists || (gid && !group?.get("memberUids")?.includes(uid))) {
    throw new HttpsError("permission-denied", "Ledger access changed.");
  }
  const members = group?.get("activeMemberUids") ?? group?.get("memberUids");
  if (gid && active && !members.includes(uid)) {
    throw new HttpsError("permission-denied", "Group membership changed.");
  }
  // Establish a fence BEFORE fetching any windows. Later commits are replayed
  // even if they happened while paging through the initial snapshot.
  const fence = user.readTime;
  if (!cursor || cursor.seconds < fence.seconds - 90 * DAY) {
    return { reset: true, more: false, cursor: checkpoint(fence), changes: [] };
  }
  const scope = feedKey(gid, gid && active ? null : uid, kind === "personal");
  const time = new Timestamp(cursor.seconds, cursor.nanos);
  const page = await db.collection("ledgerChanges")
    .where("feeds", "array-contains", scope)
    .orderBy("committed").orderBy(FieldPath.documentId())
    .startAfter(...(cursor.id ? [time, cursor.id] : [time]))
    .endAt(fence).limit(PAGE + 1).get();
  const docs = page.docs.slice(0, PAGE);
  const last = docs.at(-1);
  const more = page.size > PAGE;
  return {
    reset: false, more,
    cursor: more && last ? { ...checkpoint(last.get("committed")), id: last.id } : checkpoint(fence),
    changes: docs.map(doc => ({
      collection: doc.get("collection"), id: doc.get("id"),
      date: doc.get("removed").includes(uid) ? null : doc.get("date"),
    })),
  };
}

export const syncLedgerHistory = onCall({ invoker: "public" }, async request => {
  const start = Date.now();
  try {
    const page = await readLedgerChanges(requireVerifiedUser(request).uid, request.data);
    logger.info("ledger_sync", { changes: page.changes.length, more: page.more, reset: page.reset,
      durationMs: Date.now() - start });
    return page;
  } catch (error) {
    logger.warn("ledger_sync_failed", { code: error instanceof HttpsError ? error.code : "internal" });
    throw error;
  }
});

// One day of slack keeps in-flight readers ahead of cleanup.
export async function pruneChanges(now = Timestamp.now()) {
  const expired = await db.collection("ledgerChanges")
    .where("committed", "<", new Timestamp(now.seconds - 91 * DAY, 0))
    .limit(500).get();
  if (expired.empty) return 0;
  const batch = db.batch();
  for (const doc of expired.docs) batch.delete(doc.ref);
  await batch.commit();
  return expired.size;
}
export const pruneLedgerChanges = onSchedule({ schedule: "every 60 minutes", timeoutSeconds: 540 }, async () => {
  for (let i = 0; i < 10; i++) if (await pruneChanges() < 500) break;
  await verifyLedgers();
  await maybeRunDailyCleanup();
});
