import { logLedgerChange } from "../common/ledgerChanges";
import { notifyExpenseChange } from "../common/ledgerNotifications";
import type { Notify } from "../common/notify";
import { loadStandalonePeople, standaloneAccess } from "../common/standalonePeople";
import { computeLedgerTransitionDeltas } from "@billmates/core";
import type { ExpenseRecord } from "@billmates/schemas";
import { expenseRevisionSchema, expenseSchema } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { deltasFromExpenseRecord, type ExpenseSource } from "../common/operationsShared";
import { applyBalanceDeltasInTx, computeExpenseFromSpec, type LedgerPerson } from "../common/helpers";

export async function undoExpenseEdit({
  tx,
  notify,
  expenseRef,
  expectedVersion,
  expense,
  involvesFormer,
  actorPersonId,
  peopleByPersonId,
  activeMemberUids,
  nowIso,
  args,
  actorName,
  sourceLabel,
  revisionAuthorizedUids,
}: {
  tx: FirebaseFirestore.Transaction;
  notify: Notify;
  expenseRef: FirebaseFirestore.DocumentReference;
  expectedVersion: number;
  expense: ExpenseRecord;
  involvesFormer: boolean;
  actorPersonId: string;
  peopleByPersonId: Map<string, LedgerPerson>;
  activeMemberUids: string[];
  nowIso: string;
  args: { actorUid: string; rawInput: unknown; source: ExpenseSource; approvalId?: string };
  actorName: string;
  sourceLabel: string;
  revisionAuthorizedUids: string[];
}) {
  const targetRevSnap = await tx.get(expenseRef.collection("revisions").doc(`rev_${expectedVersion}`));
  if (!targetRevSnap.exists) {
    throw new HttpsError("not-found", "Revision snapshot not found.");
  }
  const targetRev = expenseRevisionSchema.parse(targetRevSnap.data());
  if (!targetRev.before) {
    throw new HttpsError("failed-precondition", "Cannot undo edit without a prior snapshot.");
  }
  const beforeSnap = targetRev.before;
  const financialChanged =
    beforeSnap.totalMinor !== expense.totalMinor ||
    beforeSnap.currency !== expense.currency ||
    JSON.stringify(beforeSnap.participants) !== JSON.stringify(expense.participants);

  const restoresFormer =
    expense.scopeType === "group" &&
    beforeSnap.participants.some((p) => peopleByPersonId.get(p.personId)?.status === "former");
  if ((involvesFormer || restoresFormer) && financialChanged) {
    throw new HttpsError(
      "failed-precondition",
      "Cannot undo financial edits on an expense involving a former member.",
    );
  }

  const restoredParticipants = beforeSnap.participants;
  if (expense.scopeType === "standalone")
    await loadStandalonePeople(tx, peopleByPersonId, restoredParticipants);
  const restoredCompute =
    !financialChanged || expense.scopeType === "personal"
      ? { netDeltas: [], pairDeltas: [] }
      : expense.splitMethod === "imported_net"
        ? deltasFromExpenseRecord(expense)
        : beforeSnap.pairAllocations
          ? deltasFromExpenseRecord({
              ...expense,
              participants: restoredParticipants,
              pairAllocations: beforeSnap.pairAllocations,
            })
          : computeExpenseFromSpec({
              spec: {
                splitMethod: "exact",
                amountMinor: beforeSnap.totalMinor,
                contributions: restoredParticipants
                  .filter((p) => p.paidMinor > 0)
                  .map((p) => ({
                    personId: p.personId,
                    paidMinor: p.paidMinor,
                  })),
                exactShares: restoredParticipants.map((p) => ({
                  personId: p.personId,
                  shareMinor: p.shareMinor,
                })),
              },
              defaultPayerPersonId: actorPersonId,
              peopleByPersonId,
              peopleByUid: new Map(),
              requireActiveStatus: false,
            }).deltas;

  const deferredWrites: Array<() => void> = [];
  if (financialChanged) {
    const currentDeltas = deltasFromExpenseRecord(expense);
    if (beforeSnap.currency === expense.currency) {
      await applyBalanceDeltasInTx({
        deferredWrites,
        tx,
        target: {
          scopeType: expense.scopeType,
          groupId: expense.groupId,
          activeMemberUids,
          peopleByPersonId,
        },
        currency: expense.currency,
        deltas: computeLedgerTransitionDeltas(currentDeltas, restoredCompute),
        nowIso,
      });
    } else {
      // Firestore requires reads for both currencies before any balance writes.
      await applyBalanceDeltasInTx({
        deferredWrites,
        tx,
        target: {
          scopeType: expense.scopeType,
          groupId: expense.groupId,
          activeMemberUids,
          peopleByPersonId,
        },
        currency: expense.currency,
        deltas: computeLedgerTransitionDeltas(currentDeltas, null),
        nowIso,
      });
      await applyBalanceDeltasInTx({
        deferredWrites,
        tx,
        target: {
          scopeType: expense.scopeType,
          groupId: expense.groupId,
          activeMemberUids,
          peopleByPersonId,
        },
        currency: beforeSnap.currency,
        deltas: restoredCompute,
        nowIso,
      });
    }
  }

  const nextVersion = expense.version + 1;
  const revId = `rev_${nextVersion}`;
  const restored = expenseSchema.parse({
    ...expense,
    ...(expense.scopeType === "standalone"
      ? standaloneAccess(
          restoredParticipants.map((p) => p.personId),
          peopleByPersonId,
        )
      : {}),
    description: beforeSnap.description,
    expenseDate: beforeSnap.expenseDate ?? expense.expenseDate,
    splitDetails: beforeSnap.splitDetails ?? expense.splitDetails ?? {},
    currency: beforeSnap.currency,
    totalMinor: beforeSnap.totalMinor,
    splitMethod: beforeSnap.splitMethod ?? expense.splitMethod,
    category: beforeSnap.category ?? expense.category,
    tags: beforeSnap.tags ?? expense.tags,
    participants: restoredParticipants,
    participantIds:
      expense.splitMethod === "imported_net"
        ? expense.participantIds
        : restoredParticipants.map((p) => p.personId),
    pairAllocations: financialChanged ? [...restoredCompute.pairDeltas] : expense.pairAllocations,
    version: nextVersion,
    updatedAt: nowIso,
  });
  const rev = expenseRevisionSchema.parse({
    revisionId: revId,
    expenseId: expense.expenseId,
    version: nextVersion,
    action: "restore",
    actorUid: args.actorUid,
    actorName,
    sourceChannel: args.source.channel,
    sourceLabel,
    authorizedUids: expense.scopeType === "standalone" ? restored.authorizedUids : revisionAuthorizedUids,
    createdAt: nowIso,
    summary: `Undid edit by ${actorName} via ${sourceLabel}`,
    before: targetRev.after,
    after: beforeSnap,
  });
  await notifyExpenseChange({
    notify, action: "undoEdit", expense: restored, activeMemberUids, actorUid: args.actorUid, actorName, nowIso,
  });
  for (const write of deferredWrites) write();
  logLedgerChange(tx, restored, expense.authorizedUids);
  tx.set(expenseRef, restored);
  tx.set(expenseRef.collection("revisions").doc(revId), rev);
}
