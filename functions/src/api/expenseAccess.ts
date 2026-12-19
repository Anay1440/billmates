import type { ExpenseRecord } from "@billmates/schemas";
import { expenseSchema, groupMemberSchema, groupSummarySchema } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing } from "../common/auth";

export async function authorizeExpenseWrite(args: {
  tx: FirebaseFirestore.Transaction;
  actorUid: string;
  expenseId: string;
}): Promise<{
  expense: ExpenseRecord;
  authorizedUids: string[];
  actorName: string;
}> {
  const userRef = db.collection("users").doc(args.actorUid);
  const expenseRef = db.collection("expenses").doc(args.expenseId);
  const [userSnap, expenseSnap] = await Promise.all([args.tx.get(userRef), args.tx.get(expenseRef)]);

  if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
    throw new HttpsError("failed-precondition", "Complete onboarding before managing receipts.");
  }
  const userData = userSnap.data() as Record<string, unknown>;
  assertAccountNotClosing(userData);
  const actorDisplayName = String(userData.displayName ?? "Member");
  const claimedGuestIds = Array.isArray(userData.claimedGuestIds)
    ? (userData.claimedGuestIds as string[])
    : [];

  if (!expenseSnap.exists) {
    throw new HttpsError("not-found", "Expense not found.");
  }
  const expense = expenseSchema.parse(expenseSnap.data());
  if (expense.status === "deleted") {
    throw new HttpsError("failed-precondition", "Cannot modify attachments on a deleted expense.");
  }

  let authorizedUids = expense.authorizedUids;
  let actorName = actorDisplayName;

  if (expense.scopeType === "personal") {
    if (expense.createdBy !== args.actorUid) {
      throw new HttpsError("permission-denied", "You cannot access another user's personal receipt.");
    }
    authorizedUids = [args.actorUid];
  } else if (expense.scopeType === "group" && expense.groupId) {
    const groupRef = db.collection("groups").doc(expense.groupId);
    const [groupSnap, membersSnap] = await Promise.all([
      args.tx.get(groupRef),
      args.tx.get(groupRef.collection("members")),
    ]);
    if (!groupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    const group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    const activeUids = group.activeMemberUids ?? group.memberUids;
    if (!activeUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "Only active group members can manage group receipts.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }
    authorizedUids = activeUids;
    const member = membersSnap.docs
      .map((d) => groupMemberSchema.parse(d.data()))
      .find((m) => m.uid === args.actorUid);
    if (member) actorName = member.displayName;
  } else {
    const involved =
      expense.authorizedUids.includes(args.actorUid) ||
      expense.participantIds.some((pid) => pid === args.actorUid || claimedGuestIds.includes(pid));
    if (!involved) {
      throw new HttpsError(
        "permission-denied",
        "Only participants in a standalone expense can manage its receipts.",
      );
    }
  }

  return { expense, authorizedUids, actorName };
}
