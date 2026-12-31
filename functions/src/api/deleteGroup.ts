import { isPersonalGroupId } from "@billmates/core";
import { deleteGroupInputSchema, groupSummarySchema } from "@billmates/schemas";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";
import { getActiveMemberUids } from "../common/members";

export const deleteGroup = onCall({ invoker: "public" }, async (request) => {
  const { uid } = requireVerifiedUser(request);
  const { groupId } = parseInput(deleteGroupInputSchema, request.data);
  if (isPersonalGroupId(groupId)) {
    throw new HttpsError("failed-precondition", "The Personal group cannot be deleted.");
  }

  const ref = db.collection("groups").doc(groupId);
  await db.runTransaction(async (tx) => {
    const [account, snapshot] = await Promise.all([
      tx.get(db.collection("users").doc(uid)),
      tx.get(ref),
    ]);
    assertAccountNotClosing(account.data());
    if (!account.exists) throw new HttpsError("permission-denied", "Account not found.");
    if (!snapshot.exists) throw new HttpsError("not-found", "Group not found.");
    // A deletion is final, so the group and actor uniquely identify a retry.
    if (snapshot.get("deletedBy") === uid) return;
    const group = groupSummarySchema.parse(snapshot.data());
    const active = getActiveMemberUids(group);
    if (!active.includes(uid)) {
      throw new HttpsError("permission-denied", "Only an active member can delete this group.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "Unarchive this group before deleting it.");
    }

    // Guests have no UID. Check the actual roster as well as the summary.
    const roster = await tx.get(ref.collection("members").where("status", "==", "active").limit(2));
    const [member] = roster.docs;
    if (
      group.memberCount !== 1 ||
      active.length !== 1 ||
      roster.size !== 1 ||
      !member ||
      member.get("uid") !== uid
    ) {
      throw new HttpsError(
        "failed-precondition",
        "You must be the only member to delete this group.",
      );
    }
    const schedules = await tx.get(
      db.collection("recurringExpenses").where("groupId", "==", groupId),
    );
    const now = new Date().toISOString();
    const hasOtherMembers = group.memberUids.some((memberUid) => memberUid !== uid);
    // Keep revisions and former members' departure cutoffs while any former
    // member still keeps the group in their list. Once none remain, schedule purge.
    tx.update(ref, {
      deletedBy: uid,
      deletedAt: now,
      updatedAt: now,
      archived: true,
      activeMemberUids: [],
      memberUids: FieldValue.arrayRemove(uid),
      memberCount: 0,
      ...(hasOtherMembers ? {} : { purgeRequestedAt: now }),
    });
    tx.update(member.ref, { status: "former", leftAt: now });
    for (const schedule of schedules.docs) tx.delete(schedule.ref);
  });
  return { groupId };
});
