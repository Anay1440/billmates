import { isPersonalGroupId } from "@billmates/core";
import { deleteGroupInputSchema, groupSummarySchema } from "@billmates/schemas";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";
import { getActiveMemberUids } from "../common/members";

export async function executeDismissFormerGroup(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<{ groupId: string; purgeScheduled: boolean }> {
  const { groupId } = parseInput(deleteGroupInputSchema, args.rawInput);
  if (isPersonalGroupId(groupId)) {
    throw new HttpsError("failed-precondition", "The Personal group cannot be removed.");
  }

  const ref = db.collection("groups").doc(groupId);
  return db.runTransaction(async (tx) => {
    const [account, snapshot] = await Promise.all([
      tx.get(db.collection("users").doc(args.actorUid)),
      tx.get(ref),
    ]);
    assertAccountNotClosing(account.data());
    if (!account.exists) throw new HttpsError("permission-denied", "Account not found.");
    if (!snapshot.exists) {
      return { groupId, purgeScheduled: false };
    }

    const group = groupSummarySchema.parse({ ...snapshot.data(), groupId: snapshot.id });
    const active = getActiveMemberUids(group);
    if (active.includes(args.actorUid)) {
      throw new HttpsError(
        "failed-precondition",
        "Leave this group before removing it from your list.",
      );
    }

    if (!group.memberUids.includes(args.actorUid)) {
      return {
        groupId,
        purgeScheduled: Boolean(group.dismissedMemberUids?.includes(args.actorUid) && snapshot.get("purgeRequestedAt")),
      };
    }

    const remainingMembers = group.memberUids.filter((u) => u !== args.actorUid);
    const shouldPurge = remainingMembers.length === 0 && active.length === 0;
    const now = new Date().toISOString();

    tx.update(ref, {
      memberUids: FieldValue.arrayRemove(args.actorUid),
      dismissedMemberUids: FieldValue.arrayUnion(args.actorUid),
      updatedAt: now,
      ...(shouldPurge ? { archived: true, purgeRequestedAt: now } : {}),
    });

    return { groupId, purgeScheduled: shouldPurge };
  });
}

export const dismissFormerGroup = onCall({ invoker: "public" }, async (request) => {
  const { uid } = requireVerifiedUser(request);
  return executeDismissFormerGroup({
    actorUid: uid,
    rawInput: request.data,
  });
});
