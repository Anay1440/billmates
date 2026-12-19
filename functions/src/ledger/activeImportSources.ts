import { HttpsError } from "firebase-functions/v2/https";
import type { ImportJobRow } from "@billmates/schemas";
import { db } from "../admin";

// The group is read and updated by applyImportBatch, so competing jobs retry
// against the committed ledger. Preview alone cannot protect overlapping jobs.
export async function activeImportSources(
  tx: FirebaseFirestore.Transaction,
  groupId: string,
  rows: readonly ImportJobRow[],
) {
  const sourceIds = [...new Set(rows.map((row) => row.sourceId))];
  const active = new Set<string>();
  if (!sourceIds.length) return active;
  const snapshots = await Promise.all(
    ["expenses", "settlements"].map((collection) =>
      tx.get(
        db
          .collection(collection)
          .where("groupId", "==", groupId)
          .where("status", "==", "active")
          .where("importSource.sourceId", "in", sourceIds)
          .select("importSource.sourceId")
          .limit(sourceIds.length + 1),
      ),
    ),
  );
  for (const snapshot of snapshots) {
    if (snapshot.size > sourceIds.length) {
      throw new HttpsError("failed-precondition", "Existing duplicate import records need review.");
    }
    for (const doc of snapshot.docs) active.add(doc.get("importSource.sourceId"));
  }
  return active;
}
