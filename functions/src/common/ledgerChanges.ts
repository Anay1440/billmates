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
  touched = new Set<string>(),
) {
  const groupId = row.groupId ?? null;
  const audience = new Set<string>(row.authorizedUids ?? []);
  const feeds = [...audience].map(uid => feedKey(groupId, uid, row.scopeType === "personal"));
  if (groupId) feeds.push(feedKey(groupId, null));
  const removed = previous.filter(uid => !audience.has(uid));
  const change = db.collection("ledgerChanges").doc();
  const heads: { set(ref: FirebaseFirestore.DocumentReference, data: FirebaseFirestore.DocumentData): unknown } = writer;
  function signal(ref: FirebaseFirestore.DocumentReference) {
    if (touched.has(ref.path)) return;
    heads.set(ref, head);
    touched.add(ref.path);
  }
  const head = { token: change.id, committed: FieldValue.serverTimestamp() };
  if (groupId) {
    signal(db.collection("ledgerHeads").doc(groupId));
  } else {
    const kind = row.scopeType === "personal" ? "personal" : "friend";
    for (const uid of new Set([...audience, ...removed])) {
      signal(db.collection("users").doc(uid).collection("ledgerHeads").doc(kind));
    }
  }
  writer.create(change, {
    feeds: [...feeds, ...removed.map(uid => feedKey(groupId, uid))],
    removed,
    collection: row.expenseId ? "expenses" : "settlements",
    id: row.expenseId ?? row.settlementId,
    date: row.expenseDate ?? row.settlementDate ?? null,
    committed: FieldValue.serverTimestamp(),
  });
}
