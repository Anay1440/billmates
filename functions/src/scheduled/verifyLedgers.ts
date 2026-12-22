import { FieldPath } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { db } from "../admin";
import { auditGroup } from "../common/auditGroup";

export async function verifyLedgers() {
  const checkpoint = db.doc("maintenance/groupAudit");
  const saved = await checkpoint.get();
  const query = db.collection("ledgerHeads").orderBy("committed").orderBy(FieldPath.documentId());
  const page = await (saved.exists ? query.startAfter(saved.get("time"), saved.get("id")) : query)
    .limit(5).get();
  for (const head of page.docs) {
    const start = Date.now();
    const report = await auditGroup(head.id, false);
    const log = report.status === "ok" ? logger.info : logger.warn;
    log("group_integrity", { ...report, durationMs: Date.now() - start, token: head.get("token") });
    await checkpoint.set({ time: head.get("committed"), id: head.id });
  }
}
