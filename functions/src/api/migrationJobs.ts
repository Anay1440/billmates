import type { ImportJobRow } from "@billmates/schemas";
import {
  createImportJobInputSchema,
  createImportJobResultSchema,
  getImportJobInputSchema,
  groupMemberSchema,
  groupSummarySchema,
  guestRecordSchema,
  importJobSchema,
  importJobSummarySchema,
  importPreviewInputSchema,
  processImportJobInputSchema,
  processImportJobResultSchema,
  type ImportJob,
  type ImportPreviewResult,
} from "@billmates/schemas";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { randomUUID } from "node:crypto";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import { applyImportBatch } from "../ledger/importOperations";
import { parseInput, requireVerifiedUser } from "../common/auth";
import { normalizeName, stripUndefinedDeep } from "../common/migrationHelpers";
import { buildImportPlan } from "./migrationPlan";
import { replacePendingGuestIdsInRow } from "./remapImportGuests";
export * from "./legacyImportActivity";

function summarizeJob(job: ImportJob) {
  const { rows, ...summary } = job;
  void rows;
  return importJobSummarySchema.parse(summary);
}

function computeJobCounts(rows: readonly ImportJobRow[]) {
  let importedCount = 0;
  let replayedCount = 0;
  let heldCount = 0;
  let invalidCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  for (const row of rows) {
    if (row.status === "imported") importedCount += 1;
    else if (row.status === "replayed") replayedCount += 1;
    else if (row.status === "held") heldCount += 1;
    else if (row.status === "invalid") invalidCount += 1;
    else if (row.status === "skipped") skippedCount += 1;
    else if (row.status === "failed") failedCount += 1;
  }
  return {
    importedCount,
    replayedCount,
    heldCount,
    invalidCount,
    skippedCount,
    failedCount,
  };
}

export async function executePreviewImport(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<ImportPreviewResult> {
  const input = parseInput(importPreviewInputSchema, args.rawInput);
  const { plan } = await buildImportPlan({
    actorUid: args.actorUid,
    input,
  });
  return plan.preview;
}

export async function executeCreateImportJob(args: { actorUid: string; rawInput: unknown }) {
  const input = parseInput(createImportJobInputSchema, args.rawInput);
  const { group, plan } = await buildImportPlan({
    actorUid: args.actorUid,
    input,
  });

  if (group.archived) {
    throw new HttpsError("failed-precondition", "This group is archived and read-only.");
  }

  const importId = plan.preview.importId;
  const jobRef = db.collection("importJobs").doc(importId);
  const groupRef = db.collection("groups").doc(group.groupId);

  return db.runTransaction(async (tx) => {
    const nowIso = new Date().toISOString();
    const [existingJobSnap, txGroupSnap, txMembersSnap] = await Promise.all([
      tx.get(jobRef),
      tx.get(groupRef),
      tx.get(groupRef.collection("members")),
    ]);

    if (existingJobSnap.exists) {
      const existing = importJobSchema.parse(existingJobSnap.data());
      if (existing.ownerUid !== args.actorUid) {
        throw new HttpsError("permission-denied", "Import job belongs to another account.");
      }
      if (existing.groupId !== group.groupId) {
        throw new HttpsError("already-exists", "Import ID already exists for another group.");
      }
      return createImportJobResultSchema.parse({
        job: summarizeJob(existing),
        created: false,
      });
    }

    if (!txGroupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    const txGroup = groupSummarySchema.parse({
      ...txGroupSnap.data(),
      groupId: txGroupSnap.id,
    });
    if (!getActiveMemberUids(txGroup).includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "Only active group members can import into this group.");
    }
    if (txGroup.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }

    const txMembers = txMembersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
    const activeMembers = txMembers.filter((m) => m.status === "active");
    const guestIdMap = new Map<string, string>();
    let createdGuests = 0;

    for (const pending of plan.pendingGuests) {
      const existingGuest = activeMembers.find(
        (m) => m.kind === "guest" && normalizeName(m.displayName) === pending.normalizedKey,
      );
      if (existingGuest) {
        guestIdMap.set(`pending_guest:${pending.normalizedKey}`, existingGuest.personId);
        continue;
      }
      const guestId = `guest_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
      const guestDoc = guestRecordSchema.parse({
        guestId,
        displayName: pending.displayName,
        createdBy: args.actorUid,
        groupIds: [group.groupId],
        claimedByUid: null,
        claimedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      const memberDoc = groupMemberSchema.parse({
        personId: guestId,
        kind: "guest",
        uid: null,
        displayName: pending.displayName,
        username: null,
        status: "active",
        joinedAt: nowIso,
        leftAt: null,
        addedBy: args.actorUid,
      });
      tx.set(db.collection("guests").doc(guestId), guestDoc);
      tx.set(groupRef.collection("members").doc(guestId), memberDoc);
      guestIdMap.set(`pending_guest:${pending.normalizedKey}`, guestId);
      createdGuests += 1;
    }

    if (createdGuests > 0) {
      tx.update(groupRef, {
        memberCount: activeMembers.length + createdGuests,
        updatedAt: nowIso,
      });
    }

    const finalRows = plan.jobRows.map((row) =>
      stripUndefinedDeep(replacePendingGuestIdsInRow(row, guestIdMap)),
    );
    const initialCounts = computeJobCounts(finalRows);
    const allDone = finalRows.every((r) => r.status !== "ready");

    const job = stripUndefinedDeep(
      importJobSchema.parse({
        importId,
        ownerUid: args.actorUid,
        groupId: group.groupId,
        format: plan.preview.format,
        fileName: input.fileName ?? null,
        status: allDone ? "completed" : "pending",
        rows: finalRows,
        nextIndex: allDone ? finalRows.length : 0,
        ...initialCounts,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: allDone ? nowIso : null,
        lastError: null,
      }),
    );

    tx.set(jobRef, job);
    saveImportActivity(tx, job, getActiveMemberUids(txGroup));
    return createImportJobResultSchema.parse({
      job: summarizeJob(job),
      created: true,
    });
  });
}

function saveImportActivity(tx: FirebaseFirestore.Transaction, job: ImportJob, authorizedUids: string[]) {
  tx.set(db.collection("importActivity").doc(job.importId), {
    ...summarizeJob(job),
    fileName: null,
    authorizedUids,
  });
}

export async function executeProcessImportJob(args: { actorUid: string; rawInput: unknown }, undo = false) {
  const input = parseInput(processImportJobInputSchema, args.rawInput);
  const jobRef = db.collection("importJobs").doc(input.importId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(jobRef);
    if (!snap.exists) throw new HttpsError("not-found", "Import job not found.");
    const job = importJobSchema.parse(snap.data());
    if (job.ownerUid !== args.actorUid)
      throw new HttpsError("permission-denied", "Only the importer can change this job.");
    if (undo && job.status !== "completed")
      throw new HttpsError("failed-precondition", "Finish the import before undoing it.");
    const start = undo ? (job.undoIndex ?? 0) : job.nextIndex;
    const end = Math.min(start + input.maxRows, job.rows.length);
    const now = new Date().toISOString();
    const authorizedUids = await applyImportBatch(tx, job, job.rows.slice(start, end), now, undo);
    const done = end === job.rows.length;
    const updated = stripUndefinedDeep(
      importJobSchema.parse({
        ...job,
        ...computeJobCounts(job.rows),
        updatedAt: now,
        lastError: null,
        ...(undo
          ? { undoIndex: end, undoneAt: done ? (job.undoneAt ?? now) : null }
          : {
              nextIndex: end,
              status: done ? "completed" : "processing",
              completedAt: done ? (job.completedAt ?? now) : null,
            }),
      }),
    );
    tx.set(jobRef, updated);
    saveImportActivity(tx, updated, authorizedUids);
    return processImportJobResultSchema.parse({
      job: summarizeJob(updated),
      processedThisCall: end - start,
      done,
    });
  });
}

export const undoImportJob = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeProcessImportJob({ actorUid: actor.uid, rawInput: request.data }, true);
});

export async function executeGetImportJob(args: { actorUid: string; rawInput: unknown }): Promise<ImportJob> {
  const input = parseInput(getImportJobInputSchema, args.rawInput);
  const snap = await db.collection("importJobs").doc(input.importId).get();
  if (!snap.exists) {
    throw new HttpsError("not-found", "Import job not found.");
  }
  const job = importJobSchema.parse(snap.data());
  if (job.ownerUid !== args.actorUid) {
    throw new HttpsError("permission-denied", "Import job belongs to another account.");
  }
  return job;
}
