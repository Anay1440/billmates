import { logLedgerChange } from "../common/ledgerChanges";
import { notifyExpenseChange } from "../common/ledgerNotifications";
import { runNotifyingTransaction } from "../common/notify";
import { loadStandalonePeople } from "../common/standalonePeople";
import { computeLedgerTransitionDeltas, formatMinorUnits } from "@billmates/core";
import {
  deleteExpenseInputSchema,
  expenseCommandResultSchema,
  expenseRevisionSchema,
  expenseSchema,
  groupMemberSchema,
  groupSummarySchema,
  type ExpenseCommandResult,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing } from "../common/auth";
import { getActiveMemberUids } from "../common/members";
import {
  buildPeopleMapsFromMembers,
  deltasFromExpenseRecord,
  type ExpenseSource,
} from "../common/operationsShared";
import { buildApprovalParamsDigest, markMcpApprovalConsumed, verifyMcpApprovalInTx } from "../common/approvals";
import { applyBalanceDeltasInTx, buildInputDigest, buildOperationId, type LedgerPerson } from "../common/helpers";

export async function executeDeleteExpense(args: {
  actorUid: string;
  rawInput: unknown;
  source: ExpenseSource;
  approvalId?: string;
}): Promise<ExpenseCommandResult> {
  const parsed = deleteExpenseInputSchema.safeParse(args.rawInput);
  if (!parsed.success) {
    throw new HttpsError(
      "invalid-argument",
      parsed.error.issues[0]?.message ?? "Invalid delete expense input.",
    );
  }
  const input = parsed.data;
  const inputDigest = buildInputDigest(args.actorUid, "delete_expense", input);
  const operationId = buildOperationId(args.actorUid, input.retryKey);

  return runNotifyingTransaction(async (tx, notify) => {
    const nowIso = new Date().toISOString();
    const operationRef = db.collection("operations").doc(operationId);
    const expenseRef = db.collection("expenses").doc(input.expenseId);
    const userRef = db.collection("users").doc(args.actorUid);

    const [operationSnap, expenseSnap, userSnap] = await Promise.all([
      tx.get(operationRef),
      tx.get(expenseRef),
      tx.get(userRef),
    ]);

    if (operationSnap.exists) {
      const opData = operationSnap.data() as Record<string, unknown>;
      if (opData.actorUid !== args.actorUid) {
        throw new HttpsError("permission-denied", "Operation key belongs to another account.");
      }
      if (opData.inputDigest !== inputDigest) {
        throw new HttpsError("already-exists", "Retry key was already used with different delete input.");
      }
      return expenseCommandResultSchema.parse({
        ...(opData.result as Record<string, unknown>),
        replayed: true,
      });
    }

    if (!expenseSnap.exists) {
      throw new HttpsError("not-found", "Expense not found.");
    }
    const existing = expenseSchema.parse(expenseSnap.data());
    if (existing.status === "deleted") {
      throw new HttpsError("failed-precondition", "Expense is already deleted.");
    }
    if (existing.version !== input.expectedVersion) {
      throw new HttpsError(
        "failed-precondition",
        `Expense is at version ${existing.version}. Refresh before deleting.`,
      );
    }

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before deleting expenses.");
    }
    const userData = userSnap.data() as Record<string, unknown>;
    assertAccountNotClosing(userData);
    const actorDisplayName = String(userData.displayName ?? "Member");
    const claimedGuestIds = Array.isArray(userData.claimedGuestIds)
      ? (userData.claimedGuestIds as string[])
      : [];

    let activeMemberUids: string[] = [args.actorUid];
    let actorPersonId = args.actorUid;
    const peopleByPersonId = new Map<string, LedgerPerson>();

    if (existing.scopeType === "group" && existing.groupId) {
      const groupRef = db.collection("groups").doc(existing.groupId);
      const [groupSnap, membersSnap] = await Promise.all([
        tx.get(groupRef),
        tx.get(groupRef.collection("members")),
      ]);
      if (!groupSnap.exists) {
        throw new HttpsError("not-found", "Group not found.");
      }
      const group = groupSummarySchema.parse({
        ...groupSnap.data(),
        groupId: groupSnap.id,
      });
      activeMemberUids = getActiveMemberUids(group);
      if (!activeMemberUids.includes(args.actorUid)) {
        throw new HttpsError("permission-denied", "Only active group members can delete group expenses.");
      }
      if (group.archived) {
        throw new HttpsError("failed-precondition", "This group is archived and read-only.");
      }
      const parsedMembers = membersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
      const maps = buildPeopleMapsFromMembers(parsedMembers);
      maps.peopleByPersonId.forEach((v, k) => peopleByPersonId.set(k, v));
      actorPersonId = maps.peopleByUid.get(args.actorUid)?.personId ?? args.actorUid;

      const involvesFormer = existing.participantIds.some(
        (pid) => peopleByPersonId.get(pid)?.status === "former",
      );
      if (involvesFormer) {
        throw new HttpsError("failed-precondition", "Expenses involving a former member cannot be deleted.");
      }
    } else if (existing.scopeType === "personal") {
      if (existing.createdBy !== args.actorUid) {
        throw new HttpsError("permission-denied", "Only the owner can delete a personal expense.");
      }
    } else {
      const involved =
        existing.authorizedUids.includes(args.actorUid) ||
        existing.participantIds.some((pid) => pid === args.actorUid || claimedGuestIds.includes(pid));
      if (!involved) {
        throw new HttpsError("permission-denied", "Only participants in a standalone expense can delete it.");
      }
      await loadStandalonePeople(tx, peopleByPersonId, existing.participants);
    }

    let approvalRefToConsume: FirebaseFirestore.DocumentReference | null = null;
    if (args.source.channel === "mcp") {
      if (!args.approvalId || !args.source.grantId) {
        throw new HttpsError(
          "permission-denied",
          "Explicit user approval in BillMates is required before deleting an expense via MCP.",
        );
      }
      approvalRefToConsume = await verifyMcpApprovalInTx({
        tx,
        approvalId: args.approvalId,
        uid: args.actorUid,
        grantId: args.source.grantId,
        action: "delete_expense",
        targetId: existing.expenseId,
        expectedVersion: input.expectedVersion,
        paramsDigest: buildApprovalParamsDigest({
          expenseId: existing.expenseId,
          expectedVersion: input.expectedVersion,
        }),
      });
    }

    const actorName = peopleByPersonId.get(actorPersonId)?.displayName ?? actorDisplayName;
    await notifyExpenseChange({
      notify, action: "delete", expense: existing, activeMemberUids, actorUid: args.actorUid, actorName, nowIso,
    });
    const reversalDeltas = computeLedgerTransitionDeltas(deltasFromExpenseRecord(existing), null);

    const updatedBalances = await applyBalanceDeltasInTx({
      tx,
      target: {
        scopeType: existing.scopeType,
        groupId: existing.groupId,
        activeMemberUids,
        peopleByPersonId,
      },
      currency: existing.currency,
      deltas: reversalDeltas,
      nowIso,
    });

    if (approvalRefToConsume) {
      markMcpApprovalConsumed(tx, approvalRefToConsume, nowIso);
    }

    const nextVersion = existing.version + 1;
    const sourceLabel = args.source.channel === "web" ? "Web" : args.source.clientName || "MCP";
    const revisionAuthorizedUids =
      existing.scopeType === "group" ? activeMemberUids : existing.authorizedUids;

    const deletedExpense = expenseSchema.parse({
      ...existing,
      status: "deleted",
      version: nextVersion,
      deletedAt: nowIso,
      deletedBy: args.actorUid,
      deletedByName: actorName,
      updatedAt: nowIso,
    });

    const revisionId = `rev_${nextVersion}`;
    const revision = expenseRevisionSchema.parse({
      revisionId,
      expenseId: existing.expenseId,
      version: nextVersion,
      action: "delete",
      actorUid: args.actorUid,
      actorName,
      sourceChannel: args.source.channel,
      sourceLabel,
      authorizedUids: revisionAuthorizedUids,
      createdAt: nowIso,
      summary: `Deleted by ${actorName} via ${sourceLabel}`,
      before: {
        description: existing.description,
        currency: existing.currency,
        totalMinor: existing.totalMinor,
        splitMethod: existing.splitMethod,
        category: existing.category,
        tags: existing.tags,
        status: existing.status,
        participants: existing.participants,
      },
      after: {
        description: existing.description,
        currency: existing.currency,
        totalMinor: 0,
        splitMethod: existing.splitMethod,
        category: existing.category,
        tags: existing.tags,
        status: "deleted",
        participants: existing.participants.map((p) => ({
          ...p,
          paidMinor: 0,
          shareMinor: 0,
        })),
      },
    });

    logLedgerChange(tx, deletedExpense);
    tx.set(expenseRef, deletedExpense);
    tx.set(expenseRef.collection("revisions").doc(revisionId), revision);
    if (existing.groupId) {
      tx.update(db.collection("groups").doc(existing.groupId), {
        updatedAt: nowIso,
      });
    }

    const receiptText = `Deleted ${existing.description} · ${formatMinorUnits(existing.totalMinor, existing.currency)} reversed.`;
    const result = expenseCommandResultSchema.parse({
      operationId,
      replayed: false,
      expense: deletedExpense,
      balances: updatedBalances,
      receiptText,
    });

    tx.set(operationRef, {
      operationId,
      opKind: "delete_expense",
      actorUid: args.actorUid,
      retryKey: input.retryKey,
      inputDigest,
      status: "applied",
      targetType: "expense",
      targetId: existing.expenseId,
      resultingVersion: nextVersion,
      sourceChannel: args.source.channel,
      sourceLabel,
      result,
      createdAt: nowIso,
    });

    return result;
  });
}
