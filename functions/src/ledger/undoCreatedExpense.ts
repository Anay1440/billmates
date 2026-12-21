import { logLedgerChange } from "../common/ledgerChanges";
import { computeLedgerTransitionDeltas } from "@billmates/core";
import type { ExpenseRecord } from "@billmates/schemas";
import { expenseRevisionSchema, expenseSchema } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { deltasFromExpenseRecord, type ExpenseSource } from "../common/operationsShared";
import { buildApprovalParamsDigest, markMcpApprovalConsumed, verifyMcpApprovalInTx } from "../common/approvals";
import { applyBalanceDeltasInTx, type LedgerPerson } from "../common/helpers";

export async function undoCreatedExpense({
  expense,
  involvesFormer,
  args,
  tx,
  input,
  activeMemberUids,
  peopleByPersonId,
  nowIso,
  actorName,
  sourceLabel,
  revisionAuthorizedUids,
  expenseRef,
}: {
  expense: ExpenseRecord;
  involvesFormer: boolean;
  args: { actorUid: string; rawInput: unknown; source: ExpenseSource; approvalId?: string };
  tx: FirebaseFirestore.Transaction;
  input: { operationId: string; retryKey?: string | undefined };
  activeMemberUids: string[];
  peopleByPersonId: Map<string, LedgerPerson>;
  nowIso: string;
  actorName: string;
  sourceLabel: string;
  revisionAuthorizedUids: string[];
  expenseRef: FirebaseFirestore.DocumentReference;
}) {
  if (expense.status !== "active") {
    throw new HttpsError("failed-precondition", "This expense is already deleted.");
  }
  if (involvesFormer) {
    throw new HttpsError("failed-precondition", "Cannot undo an expense involving a former member.");
  }
  let approvalRefToConsume: FirebaseFirestore.DocumentReference | null = null;
  if (args.source.channel === "mcp") {
    if (!args.approvalId || !args.source.grantId) {
      throw new HttpsError(
        "permission-denied",
        "Explicit user approval in BillMates is required before undoing an expense via MCP.",
      );
    }
    approvalRefToConsume = await verifyMcpApprovalInTx({
      tx,
      approvalId: args.approvalId,
      uid: args.actorUid,
      grantId: args.source.grantId,
      action: "undo",
      targetId: input.operationId,
      expectedVersion: expense.version,
      paramsDigest: buildApprovalParamsDigest({
        operationId: input.operationId,
      }),
    });
  }

  const reverseDeltas = computeLedgerTransitionDeltas(deltasFromExpenseRecord(expense), null);
  await applyBalanceDeltasInTx({
    tx,
    target: {
      scopeType: expense.scopeType,
      groupId: expense.groupId,
      activeMemberUids,
      peopleByPersonId,
    },
    currency: expense.currency,
    deltas: reverseDeltas,
    nowIso,
  });

  if (approvalRefToConsume) {
    markMcpApprovalConsumed(tx, approvalRefToConsume, nowIso);
  }

  const nextVersion = expense.version + 1;
  const revId = `rev_${nextVersion}`;
  const deletedExpense = expenseSchema.parse({
    ...expense,
    status: "deleted",
    version: nextVersion,
    deletedAt: nowIso,
    deletedBy: args.actorUid,
    deletedByName: actorName,
    updatedAt: nowIso,
  });
  const rev = expenseRevisionSchema.parse({
    revisionId: revId,
    expenseId: expense.expenseId,
    version: nextVersion,
    action: "delete",
    actorUid: args.actorUid,
    actorName,
    sourceChannel: args.source.channel,
    sourceLabel,
    authorizedUids: revisionAuthorizedUids,
    createdAt: nowIso,
    summary: `Undid creation by ${actorName} via ${sourceLabel}`,
    before: {
      description: expense.description,
      currency: expense.currency,
      totalMinor: expense.totalMinor,
      splitMethod: expense.splitMethod,
      category: expense.category,
      tags: expense.tags,
      status: "active",
      participants: expense.participants,
    },
    after: {
      description: expense.description,
      currency: expense.currency,
      totalMinor: 0,
      splitMethod: expense.splitMethod,
      category: expense.category,
      tags: expense.tags,
      status: "deleted",
      participants: expense.participants.map((p) => ({
        ...p,
        paidMinor: 0,
        shareMinor: 0,
      })),
    },
  });
  logLedgerChange(tx, deletedExpense);
  tx.set(expenseRef, deletedExpense);
  tx.set(expenseRef.collection("revisions").doc(revId), rev);
}
