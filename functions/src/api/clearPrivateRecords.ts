import { db, getReceiptBucket } from "../admin";

// Operation results may contain full private expense snapshots. Remove them with the account.
export async function clearPrivateRecords(uid: string) {
  for (const [collection, field] of [
    ["operations", "actorUid"],
    ["oauthCodes", "uid"],
    ["attachmentUploadSessions", "uid"],
    ["stagedReceipts", "uploadedBy"],
  ] as const) {
    const query = db.collection(collection).where(field, "==", uid).limit(100);
    for (;;) {
      const page = await query.get();
      if (page.empty) break;
      const batch = db.batch();
      for (const doc of page.docs) {
        if (collection === "stagedReceipts") {
          const path = doc.get("storagePath");
          if (typeof path === "string" && path.startsWith("stagedReceipts/" + uid + "/")) {
            await getReceiptBucket().file(path).delete({ ignoreNotFound: true });
          }
        }
        batch.delete(doc.ref);
      }
      await batch.commit();
    }
  }
}
