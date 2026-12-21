import { logLedgerChange } from "../common/ledgerChanges";
import { activeImportSources } from "./activeImportSources";
import { buildImportRecord } from "./importRowRecords";
import {
  computeLedgerTransitionDeltas,
  computeSettlementDeltas,
  type ComputedLedgerDeltas,
  type CurrencyCode,
} from "@billmates/core";
import {
  expenseRevisionSchema,
  expenseSchema,
  groupMemberSchema,
  groupSummarySchema,
  settlementSchema,
  type ExpenseRecord,
  type ImportJob,
  type ImportJobRow,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { createHash } from "node:crypto";
import { db } from "../admin";
import { assertAccountNotClosing } from "../common/auth";
import { getActiveMemberUids } from "../common/members";
import { buildPeopleMapsFromMembers, deltasFromExpenseRecord } from "../common/operationsShared";
import { applyBalanceDeltasInTx } from "../common/helpers";

function deterministicImportRetryKey(importId: string, rowId: string, sourceRowId: string): string {
  const source = `${importId}:${rowId}:${sourceRowId}`;
  const digest = createHash("sha256").update(source).digest("hex").slice(0, 32);
  return `import_${digest}`;
}

// The job cursor, documents, revisions and balance changes commit together.
// All reads must finish before the first Firestore transaction write.
export async function applyImportBatch(
  tx: FirebaseFirestore.Transaction,
  job: ImportJob,
  rows: ImportJobRow[],
  nowIso: string,
  undo: boolean,
) {
  const touched = new Set<string>();
  const { groupId, ownerUid: actorUid, importId } = job;
  const groupRef = db.collection("groups").doc(groupId);
  const [userSnap, groupSnap, membersSnap] = await Promise.all([
    tx.get(db.collection("users").doc(actorUid)),
    tx.get(groupRef),
    tx.get(groupRef.collection("members")),
  ]);
  if (!userSnap.data()?.onboardingCompleted)
    throw new HttpsError("failed-precondition", "Complete onboarding first.");
  assertAccountNotClosing(userSnap.data()!);
  if (!groupSnap.exists) throw new HttpsError("not-found", "Group not found.");
  const group = groupSummarySchema.parse({ ...groupSnap.data(), groupId });
  const authorizedUids = getActiveMemberUids(group);
  const { peopleByPersonId, peopleByUid } = buildPeopleMapsFromMembers(
    membersSnap.docs.map((d) => groupMemberSchema.parse(d.data())),
  );
  const actor = peopleByUid.get(actorUid);
  if (!authorizedUids.includes(actorUid) || actor?.status !== "active")
    throw new HttpsError("permission-denied", "Only active members can change an import.");
  if (group.archived) throw new HttpsError("failed-precondition", "This group is archived and read-only.");
  const pending = rows.filter((row) =>
    undo
      ? row.resultId && (row.status === "imported" || row.status === "replayed")
      : row.status === "ready" && row.planStatus === "ready",
  );
  const refs = pending.map((row) =>
    db
      .collection(row.kind === "repayment" ? "settlements" : "expenses")
      .doc(row.resultId ?? deterministicImportRetryKey(importId, row.rowId, row.sourceRowId)),
  );
  const existing = refs.length ? await tx.getAll(...refs) : [];
  const activeSources = await activeImportSources(tx, groupId, undo ? [] : pending);
  const writes: Array<() => void> = [];
  const totals = new Map<CurrencyCode, ComputedLedgerDeltas[]>();
  function add(currency: CurrencyCode, deltas: ComputedLedgerDeltas) {
    const list = totals.get(currency) ?? [];
    list.push(deltas);
    totals.set(currency, list);
  }
  function saveExpense(ref: FirebaseFirestore.DocumentReference, e: ExpenseRecord) {
    const version = undo ? e.version + 1 : 1;
    const after = undo
      ? expenseSchema.parse({
          ...e,
          status: "deleted",
          version,
          deletedAt: nowIso,
          deletedBy: actorUid,
          deletedByName: actor!.displayName,
          updatedAt: nowIso,
        })
      : e;
    const revision = expenseRevisionSchema.parse({
      revisionId: "rev_" + version,
      expenseId: e.expenseId,
      version,
      action: undo ? "delete" : "create",
      actorUid,
      actorName: actor!.displayName,
      sourceChannel: "web",
      sourceLabel: "Import",
      authorizedUids,
      createdAt: nowIso,
      summary: undo ? "Import undone" : "Imported expense",
      ...(undo ? { before: e } : {}),
      after: undo
        ? {
            ...after,
            totalMinor: 0,
            participants: e.participants.map((p) => ({
              ...p,
              paidMinor: 0,
              shareMinor: 0,
            })),
          }
        : after,
    });
    writes.push(() => {
      logLedgerChange(tx, after, [], touched);
      tx.set(ref, after);
      tx.set(ref.collection("revisions").doc(revision.revisionId), revision);
    });
  }
  for (const [i, row] of pending.entries()) {
    const ref = refs[i]!;
    const data = existing[i]!.data();
    if (
      data &&
      (data.groupId !== groupId ||
        data.importSource?.importId !== importId ||
        data.importSource?.sourceRowId !== row.sourceRowId)
    )
      throw new HttpsError("failed-precondition", "The record does not belong to this import.");
    if (undo) {
      if (!data || data.status === "deleted") continue;
      const involved = row.kind === "repayment" ? [data.fromPersonId, data.toPersonId] : data.participantIds;
      const departed =
        Array.isArray(involved) && involved.some((id) => peopleByPersonId.get(id)?.status !== "active");
      if (departed || data.updatedAt !== data.createdAt || (data.version ?? 1) !== 1) {
        job.undoSkipped = (job.undoSkipped ?? 0) + 1;
        continue;
      }
      if (row.kind === "repayment") {
        const s = settlementSchema.parse(data);
        add(s.currency, computeSettlementDeltas(s));
        writes.push(() => {
          logLedgerChange(tx, s, [], touched);
          tx.update(ref, {
            status: "deleted",
            deletedAt: nowIso,
            deletedBy: actorUid,
            updatedAt: nowIso,
          });
        });
      } else {
        const e = expenseSchema.parse(data);
        add(e.currency, deltasFromExpenseRecord(e));
        saveExpense(ref, e);
      }
      continue;
    }
    row.processedAt = nowIso;
    if (data) {
      row.status = "replayed";
      row.resultId = ref.id;
      continue;
    }
    if (activeSources.has(row.sourceId)) {
      row.status = "skipped";
      row.duplicateCandidate = true;
      row.issues.push({
        code: "already_imported",
        severity: "info",
        message: "This source record already exists.",
      });
      continue;
    }
    try {
      const record = buildImportRecord({
        row,
        job,
        refId: ref.id,
        groupId,
        groupName: group.name,
        actorUid,
        actor,
        authorizedUids,
        peopleByPersonId,
        peopleByUid,
        nowIso,
      });
      if (record.kind === "repayment") {
        add(record.settlement.currency, record.deltas);
        writes.push(() => {
          logLedgerChange(tx, record.settlement, [], touched);
          tx.set(ref, record.settlement);
        });
      } else {
        saveExpense(ref, record.expense);
        add(record.expense.currency, record.deltas);
      }
      activeSources.add(row.sourceId);
      row.status = "imported";
      row.resultId = ref.id;
    } catch (err) {
      row.status = "failed";
      row.issues.push({
        code: "import_row_failed",
        message: err instanceof HttpsError ? err.message : "Invalid imported record.",
        severity: "error",
      });
    }
  }
  for (const [currency, entries] of totals) {
    const combined = {
      netDeltas: entries.flatMap((e) => e.netDeltas),
      pairDeltas: entries.flatMap((e) => e.pairDeltas),
    };
    const deltas = undo
      ? computeLedgerTransitionDeltas(combined, null)
      : computeLedgerTransitionDeltas(null, combined);
    await applyBalanceDeltasInTx({
      tx,
      target: {
        scopeType: "group",
        groupId,
        activeMemberUids: authorizedUids,
        peopleByPersonId,
      },
      currency,
      deltas,
      nowIso,
      deferredWrites: writes,
    });
  }
  for (const write of writes) write();
  if (writes.length) tx.update(groupRef, { updatedAt: nowIso });
  return authorizedUids;
}
