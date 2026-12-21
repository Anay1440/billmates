import { logLedgerChange } from "../common/ledgerChanges";
import type { CreateExpenseInput } from "@billmates/schemas";
import {
  BUILT_IN_CATEGORIES,
  expenseCommandResultSchema,
  expenseRevisionSchema,
  expenseSchema,
  type ExpenseCommandResult,
  type ExpenseImportSource,
  type NotificationRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing } from "../common/auth";
import {
  buildExpenseReceiptText,
  checkExpenseLimit,
  collectRawParticipantIds,
  EXPENSE_RATE_LIMIT_MAX,
  type ExpenseSource,
} from "../common/operationsShared";
import {
  applyBalanceDeltasInTx,
  buildInputDigest,
  buildOperationId,
  normalizeTags,
  type BalanceScopeTarget,
} from "../common/helpers";
import { notifyExpenseParticipants } from "./notifyExpenseParticipants";
import { resolveExpenseParticipants } from "./resolveExpenseParticipants";
export interface CreateExpenseTxOptions {
  readonly tx: FirebaseFirestore.Transaction;
  readonly actorUid: string;
  readonly input: CreateExpenseInput;
  readonly source: ExpenseSource;
  readonly nowMs?: number;
  readonly skipRateLimit?: boolean;
  readonly skipNotifications?: boolean;
  readonly importSource?: ExpenseImportSource;
  readonly notificationKind?: "expense" | "recurring_posted";
  readonly extraEventAt?: string;
}

export async function createExpenseInTx(options: CreateExpenseTxOptions): Promise<{
  result: ExpenseCommandResult;
  notifications: NotificationRecord[];
}> {
  const { tx, actorUid, input, source } = options;
  if (input.scopeType === "group" && !input.groupId) {
    throw new HttpsError("invalid-argument", "Select a group.");
  }

  const normalizedTags = normalizeTags(input.tags);
  const inputDigest = buildInputDigest(actorUid, "create_expense", {
    ...input,
    tags: normalizedTags,
  });
  const operationId = buildOperationId(actorUid, input.retryKey);

  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const operationRef = db.collection("operations").doc(operationId);
  const userRef = db.collection("users").doc(actorUid);
  const accountRateRef = options.skipRateLimit
    ? null
    : db.collection("rateLimits").doc(`account_${actorUid}`);
  const grantRateRef =
    !options.skipRateLimit && source.grantId
      ? db.collection("rateLimits").doc(`grant_${source.grantId}`)
      : null;

  const groupRef =
    input.scopeType === "group" && input.groupId ? db.collection("groups").doc(input.groupId) : null;

  const standaloneRawIds =
    input.scopeType === "standalone" ? collectRawParticipantIds(input).filter((id) => id !== actorUid) : [];

  const [operationSnap, userSnap, accountRateSnap, grantRateSnap, groupSnap] = await Promise.all([
    tx.get(operationRef),
    tx.get(userRef),
    accountRateRef ? tx.get(accountRateRef) : Promise.resolve(null),
    grantRateRef ? tx.get(grantRateRef) : Promise.resolve(null),
    groupRef ? tx.get(groupRef) : Promise.resolve(null),
  ]);

  if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true)
    throw new HttpsError("failed-precondition", "Complete onboarding before creating an expense.");
  const userData = userSnap.data() as Record<string, unknown>;
  assertAccountNotClosing(userData);
  // Resolve duplicate retry keys before counting against rate limits.
  if (operationSnap.exists) {
    const opData = operationSnap.data() as Record<string, unknown>;
    if (opData.actorUid !== actorUid) {
      throw new HttpsError("permission-denied", "Operation key belongs to another account.");
    }
    if (opData.inputDigest !== inputDigest) {
      throw new HttpsError("already-exists", "Retry key was already used with different expense input.");
    }
    return {
      result: expenseCommandResultSchema.parse({
        ...(opData.result as Record<string, unknown>),
        replayed: true,
      }),
      notifications: [],
    };
  }

  const actorDisplayName = String(userData.displayName ?? "Member");

  const accountTimestamps = checkExpenseLimit(accountRateSnap, nowMs) ?? [];
  const grantTimestamps = checkExpenseLimit(grantRateSnap, nowMs);
  const {
    scopeId,
    group,
    activeMemberUids,
    actorPersonId,
    peopleByPersonId,
    currency,
    computed,
    authorizedUids,
  } = await resolveExpenseParticipants({
    groupRef,
    tx,
    standaloneRawIds,
    actorUid,
    input,
    groupSnap,
    actorDisplayName,
    userData,
  });

  const recipientUids =
    input.scopeType === "personal" || options.skipNotifications
      ? []
      : options.notificationKind === "recurring_posted"
        ? authorizedUids
        : authorizedUids.filter((u) => u !== actorUid);

  const recipientUserSnaps =
    recipientUids.length > 0
      ? await Promise.all(recipientUids.map((uid) => tx.get(db.collection("users").doc(uid))))
      : [];

  const balanceTarget: BalanceScopeTarget = {
    scopeType: input.scopeType,
    groupId: group?.groupId ?? null,
    activeMemberUids,
    peopleByPersonId,
  };

  const updatedBalances = await applyBalanceDeltasInTx({
    tx,
    target: balanceTarget,
    currency,
    deltas: computed.deltas,
    nowIso,
  });

  const actorName = peopleByPersonId.get(actorPersonId)?.displayName ?? actorDisplayName;
  const sourceLabel = source.channel === "web" ? "Web" : source.clientName || "MCP";
  const expenseRef = db.collection("expenses").doc();
  const expenseDate = input.expenseDate ?? nowIso;

  const expense = expenseSchema.parse({
    expenseId: expenseRef.id,
    scopeId,
    scopeType: input.scopeType,
    groupId: group?.groupId ?? null,
    groupName: group?.name ?? null,
    description: input.description,
    currency,
    totalMinor: computed.totalMinor,
    splitMethod: computed.splitMethod,
    category: input.category,
    tags: normalizedTags,
    splitDetails: computed.splitDetails,
    participants: computed.participants,
    participantIds: computed.participantIds,
    pairAllocations: computed.deltas.pairDeltas,
    ...(options.importSource ? { importSource: options.importSource } : {}),
    authorizedUids,
    status: "active",
    version: 1,
    expenseDate,
    createdBy: actorUid,
    createdByName: actorName,
    sourceChannel: source.channel,
    sourceLabel,
    deletedAt: null,
    deletedBy: null,
    deletedByName: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const revision = expenseRevisionSchema.parse({
    revisionId: "rev_1",
    expenseId: expense.expenseId,
    version: 1,
    action: "create",
    actorUid,
    actorName,
    sourceChannel: source.channel,
    sourceLabel,
    authorizedUids,
    createdAt: nowIso,
    summary: `Added by ${actorName} via ${sourceLabel}`,
    after: {
      expenseDate: expense.expenseDate,
      pairAllocations: expense.pairAllocations,
      splitDetails: expense.splitDetails,
      description: expense.description,
      currency: expense.currency,
      totalMinor: expense.totalMinor,
      splitMethod: expense.splitMethod,
      category: expense.category,
      tags: expense.tags,
      status: "active",
      participants: expense.participants,
    },
  });

  const existingCustomCats = Array.isArray(userData.customCategories)
    ? (userData.customCategories as string[])
    : [];
  const isBuiltIn = (BUILT_IN_CATEGORIES as readonly string[]).includes(input.category);
  if (!isBuiltIn && !existingCustomCats.some((c) => c.toLowerCase() === input.category.toLowerCase())) {
    tx.update(userRef, {
      customCategories: [...existingCustomCats, input.category].slice(-30),
      updatedAt: nowIso,
    });
  }

  if (accountRateRef) {
    tx.set(accountRateRef, {
      timestampsMs: [...accountTimestamps, nowMs].slice(-EXPENSE_RATE_LIMIT_MAX),
      updatedAt: nowIso,
    });
  }
  if (grantRateRef && grantTimestamps) {
    tx.set(grantRateRef, {
      timestampsMs: [...grantTimestamps, nowMs].slice(-EXPENSE_RATE_LIMIT_MAX),
      updatedAt: nowIso,
    });
  }

  logLedgerChange(tx, expense);
  tx.set(expenseRef, expense);
  tx.set(expenseRef.collection("revisions").doc("rev_1"), revision);
  if (groupRef) {
    tx.update(groupRef, { updatedAt: nowIso });
  }

  const { createdNotifications, scopeLabel } = notifyExpenseParticipants({
    input,
    group,
    options,
    expense,
    currency,
    recipientUids,
    recipientUserSnaps,
    tx,
    actorName,
    scopeId,
    nowIso,
  });

  const receiptText = buildExpenseReceiptText({
    actionLabel: "Saved",
    description: expense.description,
    scopeLabel,
    currency,
    totalMinor: expense.totalMinor,
    actorUid,
    actorPersonId,
    participants: expense.participants,
  });

  const result = expenseCommandResultSchema.parse({
    operationId,
    replayed: false,
    expense,
    balances: updatedBalances,
    receiptText,
  });

  tx.set(operationRef, {
    operationId,
    opKind: "create_expense",
    actorUid,
    retryKey: input.retryKey,
    inputDigest,
    status: "applied",
    targetType: "expense",
    targetId: expense.expenseId,
    resultingVersion: 1,
    sourceChannel: source.channel,
    sourceLabel,
    result,
    createdAt: nowIso,
  });

  return { result, notifications: createdNotifications };
}
