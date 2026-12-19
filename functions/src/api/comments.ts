import { createHash } from "node:crypto";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  addCommentInputSchema,
  expenseCommentSchema,
  expenseSchema,
  groupMemberSchema,
  groupSummarySchema,
  type ExpenseCommentRecord,
  type NotificationRecord,
} from "@billmates/schemas";
import { db } from "../admin";
import {
  dispatchWebPushNotifications,
  writeNotificationInTx,
} from "../triggers/notifications";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";

export async function executeAddComment(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<ExpenseCommentRecord> {
  const input = parseInput(addCommentInputSchema, args.rawInput);
  const nowIso = new Date().toISOString();
  const commentId = input.retryKey
    ? `cmt_${createHash("sha256")
        .update(`${args.actorUid}:${input.expenseId}:${input.retryKey}`)
        .digest("hex")
        .slice(0, 20)}`
    : db.collection("_").doc().id;

  const txOutcome = await db.runTransaction(async (tx) => {
    const expenseRef = db.collection("expenses").doc(input.expenseId);
    const commentRef = expenseRef.collection("comments").doc(commentId);
    const userRef = db.collection("users").doc(args.actorUid);

    const [expenseSnap, existingCommentSnap, userSnap] = await Promise.all([
      tx.get(expenseRef),
      tx.get(commentRef),
      tx.get(userRef),
    ]);

    if (existingCommentSnap.exists) {
      return {
        comment: expenseCommentSchema.parse(existingCommentSnap.data()),
        notifications: [] as NotificationRecord[],
      };
    }

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError(
        "failed-precondition",
        "Complete onboarding before commenting.",
      );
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

    let authorizedUids: string[] = [];
    let actorName = actorDisplayName;

    if (expense.scopeType === "personal") {
      if (expense.createdBy !== args.actorUid) {
        throw new HttpsError(
          "permission-denied",
          "You cannot comment on another person's personal expense.",
        );
      }
      authorizedUids = [args.actorUid];
    } else if (expense.scopeType === "group" && expense.groupId) {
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
      const activeUids = group.activeMemberUids ?? group.memberUids;
      if (!activeUids.includes(args.actorUid)) {
        throw new HttpsError(
          "permission-denied",
          "Only active group members can comment on group expenses.",
        );
      }
      if (group.archived) {
        throw new HttpsError(
          "failed-precondition",
          "This group is archived and read-only.",
        );
      }
      authorizedUids = activeUids;
      const member = membersSnap.docs
        .map((d) => groupMemberSchema.parse(d.data()))
        .find((m) => m.uid === args.actorUid);
      if (member) actorName = member.displayName;
    } else {
      const involved =
        expense.authorizedUids.includes(args.actorUid) ||
        expense.participantIds.some(
          (pid) => pid === args.actorUid || claimedGuestIds.includes(pid),
        );
      if (!involved) {
        throw new HttpsError(
          "permission-denied",
          "Only participants in a standalone expense can comment on it.",
        );
      }
      authorizedUids = expense.authorizedUids;
    }

    const recipientUids = authorizedUids.filter((uid) => uid !== args.actorUid);
    const recipientSnaps =
      recipientUids.length > 0
        ? await Promise.all(
            recipientUids.map((uid) => tx.get(db.collection("users").doc(uid))),
          )
        : [];

    const comment = expenseCommentSchema.parse({
      commentId,
      expenseId: expense.expenseId,
      scopeType: expense.scopeType,
      groupId: expense.groupId,
      authorId: args.actorUid,
      authorName: actorName,
      isDeletedAuthor: false,
      body: input.body,
      authorizedUids,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    tx.set(commentRef, comment);

    const notifications: NotificationRecord[] = [];
    for (let i = 0; i < recipientUids.length; i += 1) {
      const rUid = recipientUids[i]!;
      const rSnap = recipientSnaps[i]!;
      const written = writeNotificationInTx({
        tx,
        recipientUserData: rSnap.data() as Record<string, unknown> | undefined,
        payload: {
          recipientUid: rUid,
          kind: "comment",
          title: `New comment on ${expense.description}`,
          body: `${actorName}: ${input.body.slice(0, 120)}`,
          scopeId: expense.scopeId,
          relatedId: expense.expenseId,
          eventOccurredAt: nowIso,
        },
        nowIso,
      });
      if (written) notifications.push(written);
    }

    return { comment, notifications };
  });

  if (txOutcome.notifications.length > 0) {
    await dispatchWebPushNotifications(txOutcome.notifications);
  }
  return txOutcome.comment;
}

export const addComment = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeAddComment({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});
