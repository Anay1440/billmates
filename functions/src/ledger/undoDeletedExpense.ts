import { logLedgerChange } from "../common/ledgerChanges";
import type { ExpenseRecord } from "@billmates/schemas";
import { expenseRevisionSchema, expenseSchema } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { deltasFromExpenseRecord, type ExpenseSource } from "../common/operationsShared";
import { applyBalanceDeltasInTx, type LedgerPerson } from "../common/helpers";

export async function undoDeletedExpense({
  expense,
  involvesFormer,
  tx,
  activeMemberUids,
  peopleByPersonId,
  nowIso,
  args,
  actorName,
  sourceLabel,
  revisionAuthorizedUids,
  expenseRef,
}: {
  expense: ExpenseRecord;
  involvesFormer: boolean;
  tx: FirebaseFirestore.Transaction;
  activeMemberUids: string[];
  peopleByPersonId: Map<string, LedgerPerson>;
  nowIso: string;
  args: { actorUid: string; rawInput: unknown; source: ExpenseSource; approvalId?: string };
  actorName: string;
  sourceLabel: string;
  revisionAuthorizedUids: string[];
  expenseRef: FirebaseFirestore.DocumentReference;
}) {
  if (expense.status !== "deleted") {
    throw new HttpsError("failed-precondition", "Expense is already active.");
  }
  if (involvesFormer) {
    throw new HttpsError(
      "failed-precondition",
      "Cannot restore financial impact for an expense involving a former member.",
    );
  }

  const prevDeltas = deltasFromExpenseRecord(expense);
  await applyBalanceDeltasInTx({
    tx,
    target: {
      scopeType: expense.scopeType,
      groupId: expense.groupId,
      activeMemberUids,
      peopleByPersonId,
    },
    currency: expense.currency,
    deltas: prevDeltas,
    nowIso,
  });

  const nextVersion = expense.version + 1;
  const revId = `rev_${nextVersion}`;
  const restored = expenseSchema.parse({
    ...expense,
    status: "active",
    version: nextVersion,
    deletedAt: null,
    deletedBy: null,
    deletedByName: null,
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
    authorizedUids: revisionAuthorizedUids,
    createdAt: nowIso,
    summary: `Restored by ${actorName} via ${sourceLabel}`,
    after: {
      description: restored.description,
      currency: restored.currency,
      totalMinor: restored.totalMinor,
      splitMethod: restored.splitMethod,
      category: restored.category,
      tags: restored.tags,
      status: "active",
      participants: restored.participants,
    },
  });
  logLedgerChange(tx, restored);
  tx.set(expenseRef, restored);
  tx.set(expenseRef.collection("revisions").doc(revId), rev);
}
