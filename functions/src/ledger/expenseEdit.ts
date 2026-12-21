import { logLedgerChange } from "../common/ledgerChanges";
import { notifyExpenseChange } from "../common/ledgerNotifications";
import { runNotifyingTransaction } from "../common/notify";
import { standaloneAccess } from "../common/standalonePeople";
import type { EditExpenseInput } from "@billmates/schemas";
import {
  editExpenseInputSchema,
  expenseCommandResultSchema,
  expenseRevisionSchema,
  expenseSchema,
  type ExpenseCommandResult,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing } from "../common/auth";
import { buildExpenseReceiptText, type ExpenseSource } from "../common/operationsShared";
import { buildInputDigest, buildOperationId, normalizeTags } from "../common/helpers";
import { recalculateExpense } from "./recalculateExpense";
import { resolveEditParticipants } from "./resolveEditParticipants";

export async function executeEditExpense(args: {
  actorUid: string;
  rawInput: unknown;
  source: ExpenseSource;
}): Promise<ExpenseCommandResult> {
  const parsed = editExpenseInputSchema.safeParse(args.rawInput);
  if (!parsed.success) {
    throw new HttpsError(
      "invalid-argument",
      parsed.error.issues[0]?.message ?? "Invalid edit expense input.",
    );
  }
  const input: EditExpenseInput = parsed.data;
  const normalizedTags = input.tags !== undefined ? normalizeTags(input.tags) : undefined;
  const inputDigest = buildInputDigest(args.actorUid, "edit_expense", {
    ...input,
    tags: normalizedTags,
  });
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
        throw new HttpsError("already-exists", "Retry key was already used with different edit input.");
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

    if (existing.status !== "active") {
      throw new HttpsError(
        "failed-precondition",
        "Deleted expenses cannot be edited. Restore or undo deletion first.",
      );
    }

    if (existing.version !== input.expectedVersion) {
      throw new HttpsError(
        "failed-precondition",
        `Expense was updated to version ${existing.version}. Review the latest revision before editing.`,
      );
    }

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before editing expenses.");
    }
    const userData = userSnap.data() as Record<string, unknown>;
    assertAccountNotClosing(userData);
    const actorDisplayName = String(userData.displayName ?? "Member");
    const claimedGuestIds = Array.isArray(userData.claimedGuestIds)
      ? (userData.claimedGuestIds as string[])
      : [];

    const { activeMemberUids, actorPersonId, peopleByPersonId, peopleByUid } = await resolveEditParticipants({
      args,
      existing,
      tx,
      actorDisplayName,
      claimedGuestIds,
      input,
    });

    const hasFinancialInput =
      input.amountMinor !== undefined ||
      input.currency !== undefined ||
      input.splitMethod !== undefined ||
      input.payerId !== undefined ||
      input.contributions !== undefined ||
      input.participantIds !== undefined ||
      input.exactShares !== undefined ||
      input.percentageShares !== undefined ||
      input.weightedShares !== undefined ||
      input.itemized !== undefined;

    const involvesFormerMember =
      existing.scopeType === "group" &&
      existing.participantIds.some((pid) => peopleByPersonId.get(pid)?.status === "former");

    if (involvesFormerMember && hasFinancialInput) {
      throw new HttpsError(
        "failed-precondition",
        "This expense involves a former member; only descriptive corrections (description, category, tags, date) are allowed.",
      );
    }

    const {
      nextTotalMinor,
      nextCurrency,
      nextSplitMethod,
      nextParticipants,
      nextParticipantIds,
      nextPairAllocations,
      nextSplitDetails,
      updatedBalances,
      deferredWrites,
    } = await recalculateExpense({
      existing,
      hasFinancialInput,
      input,
      args,
      actorDisplayName,
      actorPersonId,
      peopleByPersonId,
      peopleByUid,
      activeMemberUids,
      tx,
      nowIso,
    });

    const nextVersion = existing.version + 1;
    const nextDescription = input.description ?? existing.description;
    const nextCategory = input.category ?? existing.category;
    const nextTags = normalizedTags ?? existing.tags;
    const nextExpenseDate = input.expenseDate ?? existing.expenseDate;
    const actorName = peopleByPersonId.get(actorPersonId)?.displayName ?? actorDisplayName;
    const sourceLabel = args.source.channel === "web" ? "Web" : args.source.clientName || "MCP";

    const revisionAuthorizedUids =
      existing.scopeType === "group" ? activeMemberUids : existing.authorizedUids;

    const updatedExpense = expenseSchema.parse({
      ...existing,
      ...(existing.scopeType === "standalone" ? standaloneAccess(nextParticipantIds, peopleByPersonId) : {}),
      description: nextDescription,
      currency: nextCurrency,
      totalMinor: nextTotalMinor,
      splitMethod: nextSplitMethod,
      category: nextCategory,
      tags: nextTags,
      splitDetails: nextSplitDetails,
      participants: nextParticipants,
      participantIds: nextParticipantIds,
      pairAllocations: nextPairAllocations,
      expenseDate: nextExpenseDate,
      version: nextVersion,
      updatedAt: nowIso,
    });

    const revisionId = `rev_${nextVersion}`;
    const revision = expenseRevisionSchema.parse({
      revisionId,
      expenseId: existing.expenseId,
      version: nextVersion,
      action: "edit",
      actorUid: args.actorUid,
      actorName,
      sourceChannel: args.source.channel,
      sourceLabel,
      authorizedUids:
        existing.scopeType === "standalone" ? updatedExpense.authorizedUids : revisionAuthorizedUids,
      createdAt: nowIso,
      summary: `Edited by ${actorName} via ${sourceLabel}`,
      before: {
        description: existing.description,
        currency: existing.currency,
        totalMinor: existing.totalMinor,
        splitMethod: existing.splitMethod,
        category: existing.category,
        tags: existing.tags,
        status: existing.status,
        participants: existing.participants,
        expenseDate: existing.expenseDate,
        splitDetails: existing.splitDetails ?? {},
        pairAllocations: existing.pairAllocations,
      },
      after: {
        description: updatedExpense.description,
        currency: updatedExpense.currency,
        totalMinor: updatedExpense.totalMinor,
        splitMethod: updatedExpense.splitMethod,
        category: updatedExpense.category,
        tags: updatedExpense.tags,
        status: updatedExpense.status,
        participants: updatedExpense.participants,
        expenseDate: updatedExpense.expenseDate,
        splitDetails: updatedExpense.splitDetails ?? {},
        pairAllocations: updatedExpense.pairAllocations,
      },
    });

    await notifyExpenseChange({
      notify, action: "edit", expense: updatedExpense, activeMemberUids, actorUid: args.actorUid, actorName, nowIso,
    });
    for (const write of deferredWrites) write();
    logLedgerChange(tx, updatedExpense, existing.authorizedUids);
    tx.set(expenseRef, updatedExpense);
    tx.set(expenseRef.collection("revisions").doc(revisionId), revision);
    if (existing.groupId) {
      tx.update(db.collection("groups").doc(existing.groupId), {
        updatedAt: nowIso,
      });
    }

    const scopeLabel =
      existing.groupName ?? (existing.scopeType === "personal" ? "Personal" : "Outside groups");
    const receiptText = buildExpenseReceiptText({
      actionLabel: "Updated",
      description: updatedExpense.description,
      scopeLabel,
      currency: updatedExpense.currency,
      totalMinor: updatedExpense.totalMinor,
      actorUid: args.actorUid,
      actorPersonId,
      participants: updatedExpense.participants,
    });

    const result = expenseCommandResultSchema.parse({
      operationId,
      replayed: false,
      expense: updatedExpense,
      balances: updatedBalances,
      receiptText,
    });

    tx.set(operationRef, {
      operationId,
      opKind: "edit_expense",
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
