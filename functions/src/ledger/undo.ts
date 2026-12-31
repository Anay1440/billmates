import { notifyExpenseChange } from "../common/ledgerNotifications";
import { runNotifyingTransaction } from "../common/notify";
import { loadStandalonePeople } from "../common/standalonePeople";
import {
  expenseSchema,
  groupMemberSchema,
  groupSummarySchema,
  undoOperationInputSchema,
  undoOperationResultSchema,
  type UndoOperationResult,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing } from "../common/auth";
import { getActiveMemberUids } from "../common/members";
import { buildPeopleMapsFromMembers, type ExpenseSource } from "../common/operationsShared";
import { buildInputDigest, buildOperationId, type LedgerPerson } from "../common/helpers";
import { undoCreatedExpense } from "./undoCreatedExpense";
import { undoDeletedExpense } from "./undoDeletedExpense";
import { undoExpenseEdit } from "./undoExpenseEdit";
import { undoSettlement } from "./undoSettlement";

export async function executeUndoOperation(args: {
  actorUid: string;
  rawInput: unknown;
  source: ExpenseSource;
  approvalId?: string;
}): Promise<UndoOperationResult> {
  const parsed = undoOperationInputSchema.safeParse(args.rawInput);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", parsed.error.issues[0]?.message ?? "Invalid undo input.");
  }
  const input = parsed.data;
  const undoRetryKey = input.retryKey ?? `undo_${input.operationId}`;
  const undoOperationId = buildOperationId(args.actorUid, undoRetryKey);
  const undoInputDigest = buildInputDigest(args.actorUid, "undo", {
    operationId: input.operationId,
  });

  return runNotifyingTransaction(async (tx, notify) => {
    const nowIso = new Date().toISOString();
    const targetOpRef = db.collection("operations").doc(input.operationId);
    const undoOpRef = db.collection("operations").doc(undoOperationId);
    const userRef = db.collection("users").doc(args.actorUid);

    const [targetOpSnap, undoOpSnap, userSnap] = await Promise.all([
      tx.get(targetOpRef),
      tx.get(undoOpRef),
      tx.get(userRef),
    ]);

    if (undoOpSnap.exists) {
      const uData = undoOpSnap.data() as Record<string, unknown>;
      if (uData.actorUid !== args.actorUid) {
        throw new HttpsError("permission-denied", "Operation key belongs to another account.");
      }
      if (uData.inputDigest !== undoInputDigest) {
        throw new HttpsError("already-exists", "Retry key was already used for a different undo.");
      }
      return undoOperationResultSchema.parse({
        ...(uData.result as Record<string, unknown>),
        replayed: true,
      });
    }

    if (!targetOpSnap.exists || targetOpSnap.get("status") === "expired") {
      throw new HttpsError("not-found", "Operation not found.");
    }
    const targetOp = targetOpSnap.data() as Record<string, unknown>;
    if (targetOp.actorUid !== args.actorUid) {
      throw new HttpsError("permission-denied", "You can only undo your own operations.");
    }

    // If this operation was already undone previously, return that exact result idempotently.
    if (typeof targetOp.undoneByOperationId === "string" && targetOp.undoResult) {
      return undoOperationResultSchema.parse({
        ...(targetOp.undoResult as Record<string, unknown>),
        replayed: true,
      });
    }

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before undoing operations.");
    }
    assertAccountNotClosing(userSnap.data() as Record<string, unknown>);
    const userData = userSnap.data() as Record<string, unknown>;
    const actorDisplayName = String(userData.displayName ?? "Member");
    const sourceLabel = args.source.channel === "web" ? "Web" : args.source.clientName || "MCP";

    const opKind = String(targetOp.opKind ?? "create_expense");
    const targetId = String(targetOp.targetId ?? "");

    if (opKind === "record_settlement") {
      return await undoSettlement({
        notify,
        targetId,
        tx,
        args,
        input,
        nowIso,
        undoOperationId,
        targetOpRef,
        undoOpRef,
        undoRetryKey,
        undoInputDigest,
        sourceLabel,
      });
    }

    // Expense operations: create_expense, edit_expense, delete_expense.
    const expenseRef = db.collection("expenses").doc(targetId);
    const expenseSnap = await tx.get(expenseRef);
    if (!expenseSnap.exists) {
      throw new HttpsError("not-found", "Target expense not found.");
    }
    const expense = expenseSchema.parse(expenseSnap.data());

    let activeMemberUids: string[] = [args.actorUid];
    const peopleByPersonId = new Map<string, LedgerPerson>();
    let actorPersonId = args.actorUid;

    if (expense.scopeType === "group" && expense.groupId) {
      const groupRef = db.collection("groups").doc(expense.groupId);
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
        throw new HttpsError(
          "permission-denied",
          "Only active group members can undo group expense actions.",
        );
      }
      if (group.archived) {
        throw new HttpsError("failed-precondition", "This group is archived and read-only.");
      }
      const maps = buildPeopleMapsFromMembers(membersSnap.docs.map((d) => groupMemberSchema.parse(d.data())));
      maps.peopleByPersonId.forEach((v, k) => peopleByPersonId.set(k, v));
      actorPersonId = maps.peopleByUid.get(args.actorUid)?.personId ?? args.actorUid;
    } else {
      if (!expense.authorizedUids.includes(args.actorUid))
        throw new HttpsError("permission-denied", "Expense access has changed.");
      await loadStandalonePeople(tx, peopleByPersonId, expense.participants);
    }

    const expectedVersion = typeof targetOp.resultingVersion === "number" ? targetOp.resultingVersion : 1;

    if (expense.version !== expectedVersion) {
      const latestRevSnap = await tx.get(expenseRef.collection("revisions").doc(`rev_${expense.version}`));
      const latestActor = latestRevSnap.exists
        ? String(latestRevSnap.data()?.actorName ?? "another member")
        : "another member";
      throw new HttpsError(
        "failed-precondition",
        `Cannot undo because ${latestActor} subsequently modified "${expense.description}" (version ${expense.version}).`,
      );
    }

    const involvesFormer =
      expense.scopeType === "group" &&
      expense.participantIds.some((pid) => peopleByPersonId.get(pid)?.status === "former");

    const actorName = peopleByPersonId.get(actorPersonId)?.displayName ?? actorDisplayName;
    const revisionAuthorizedUids = expense.scopeType === "group" ? activeMemberUids : expense.authorizedUids;

    if (opKind === "create_expense" || opKind === "delete_expense") {
      await notifyExpenseChange({
        notify,
        action: opKind === "create_expense" ? "undoCreate" : "undoDelete",
        expense,
        activeMemberUids,
        actorUid: args.actorUid,
        actorName,
        nowIso,
      });
    }
    if (opKind === "create_expense") {
      await undoCreatedExpense({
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
      });
    } else if (opKind === "delete_expense") {
      await undoDeletedExpense({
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
      });
    } else if (opKind === "edit_expense") {
      await undoExpenseEdit({
        notify,
        tx,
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
      });
    } else {
      throw new HttpsError("invalid-argument", `Unsupported operation kind for undo: ${opKind}.`);
    }

    if (expense.groupId) {
      tx.update(db.collection("groups").doc(expense.groupId), {
        updatedAt: nowIso,
      });
    }

    const receiptText = `Undid ${opKind.replace("_", " ")} on "${expense.description}".`;
    const result = undoOperationResultSchema.parse({
      operationId: undoOperationId,
      undoneOperationId: input.operationId,
      targetType: "expense",
      targetId: expense.expenseId,
      replayed: false,
      receiptText,
    });

    tx.update(targetOpRef, {
      undoneByOperationId: undoOperationId,
      undoResult: result,
    });
    tx.set(undoOpRef, {
      operationId: undoOperationId,
      opKind: "undo",
      actorUid: args.actorUid,
      retryKey: undoRetryKey,
      inputDigest: undoInputDigest,
      status: "applied",
      targetType: "expense",
      targetId: expense.expenseId,
      sourceChannel: args.source.channel,
      sourceLabel,
      result,
      createdAt: nowIso,
    });

    return result;
  });
}
