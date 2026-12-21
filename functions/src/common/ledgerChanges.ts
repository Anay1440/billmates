import { FieldValue, type Transaction, type WriteBatch } from "firebase-admin/firestore";
import { db } from "../admin";

export const feedKey = (groupId: string | null, uid: string | null, personal = false) =>
  JSON.stringify([groupId, uid, personal]);

// Include the previous audience for invalidation when an edit removes access.
// The feed is server-only. Row reads still go through the normal Security Rules.
export function logLedgerChange(
  writer: Transaction | WriteBatch,
  row: FirebaseFirestore.DocumentData,
  previous: string[] = [],
) {
  const groupId = row.groupId ?? null;
  const audience = new Set<string>(row.authorizedUids ?? []);
  const feeds = [...audience].map(uid => feedKey(groupId, uid, row.scopeType === "personal"));
  if (groupId) feeds.push(feedKey(groupId, null));
  const removed = previous.filter(uid => !audience.has(uid));
  writer.create(db.collection("ledgerChanges").doc(), {
    feeds: [...feeds, ...removed.map(uid => feedKey(groupId, uid))],
    removed,
    collection: row.expenseId ? "expenses" : "settlements",
    id: row.expenseId ?? row.settlementId,
    date: row.expenseDate ?? row.settlementDate ?? null,
    committed: FieldValue.serverTimestamp(),
  });
}
