import {
  createGuestInputSchema,
  createInvitationInputSchema,
  createInvitationResultSchema,
  groupMemberSchema,
  groupSummarySchema,
  guestRecordSchema,
  type CreateInvitationResult,
  type GuestRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { randomUUID } from "node:crypto";
import { db } from "../admin";
import { parseInput } from "../common/auth";
import { runNotifyingTransaction } from "../common/notify";

export async function executeCreateGuest(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<GuestRecord> {
  const input = parseInput(createGuestInputSchema, args.rawInput);
  const now = new Date().toISOString();
  const guestId = `guest_${randomUUID().replace(/-/g, "").slice(0, 12)}`;

  return runNotifyingTransaction(async (tx, notify) => {
    const userRef = db.collection("users").doc(args.actorUid);
    const groupRef = input.groupId ? db.collection("groups").doc(input.groupId) : null;

    const [userSnap, groupSnap, membersSnap] = await Promise.all([
      tx.get(userRef),
      groupRef ? tx.get(groupRef) : Promise.resolve(null),
      groupRef ? tx.get(groupRef.collection("members")) : Promise.resolve(null),
    ]);

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before creating a guest.");
    }

    const guest = guestRecordSchema.parse({
      guestId,
      displayName: input.displayName,
      createdBy: args.actorUid,
      groupIds: input.groupId ? [input.groupId] : [],
      claimedByUid: null,
      claimedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    if (groupRef && groupSnap && membersSnap) {
      if (!groupSnap.exists) {
        throw new HttpsError("not-found", "Group not found.");
      }
      const group = groupSummarySchema.parse({
        ...groupSnap.data(),
        groupId: groupSnap.id,
      });
      const activeUids = group.activeMemberUids ?? group.memberUids;
      if (!activeUids.includes(args.actorUid)) {
        throw new HttpsError("permission-denied", "Only active group members can add guests to this group.");
      }
      if (group.archived) {
        throw new HttpsError("failed-precondition", "This group is archived and read-only.");
      }
      const activeCount = membersSnap.docs.filter((d) => d.data().status === "active").length;
      const member = groupMemberSchema.parse({
        personId: guestId,
        kind: "guest",
        uid: null,
        displayName: input.displayName,
        username: null,
        status: "active",
        joinedAt: now,
        leftAt: null,
        addedBy: args.actorUid,
      });
      await notify({
        recipientUids: activeUids,
        actorUid: args.actorUid,
        kind: "group_member_added",
        title: "Guest added",
        body: `${userSnap.data()?.displayName} added ${member.displayName} to ${group.name}.`,
        scopeId: group.groupId,
        relatedId: guestId,
        nowIso: now,
      });
      tx.set(groupRef.collection("members").doc(guestId), member);
      tx.update(groupRef, {
        memberCount: activeCount + 1,
        updatedAt: now,
      });
    }

    tx.set(db.collection("guests").doc(guestId), guest);
    return guest;
  });
}

export async function executeCreateInvitation(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<CreateInvitationResult> {
  const input = parseInput(createInvitationInputSchema, args.rawInput);
  const now = new Date().toISOString();
  const inviteId = `inv_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

  return runNotifyingTransaction(async (tx, notify) => {
    const userRef = db.collection("users").doc(args.actorUid);
    const guestRef = input.kind === "guest_claim" ? db.collection("guests").doc(input.guestId) : null;
    const groupRef =
      input.kind === "guest_claim" && input.groupId ? db.collection("groups").doc(input.groupId) : null;

    const [userSnap, guestSnap, groupSnap, memberSnap] = await Promise.all([
      tx.get(userRef),
      guestRef ? tx.get(guestRef) : Promise.resolve(null),
      groupRef ? tx.get(groupRef) : Promise.resolve(null),
      groupRef && guestRef ? tx.get(groupRef.collection("members").doc(guestRef.id)) : Promise.resolve(null),
    ]);

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before creating invitations.");
    }
    const actorName = String(userSnap.data()?.displayName ?? "Member");

    if (input.kind === "friend") {
      tx.set(db.collection("invitations").doc(inviteId), {
        inviteId,
        kind: "friend",
        createdBy: args.actorUid,
        createdByName: actorName,
        groupId: null,
        groupName: null,
        guestId: null,
        guestName: null,
        invitedEmailLower: null,
        status: "pending",
        claimedByUid: null,
        claimedAt: null,
        createdAt: now,
        expiresAt: null,
      });
      return createInvitationResultSchema.parse({
        inviteId,
        kind: "friend",
        invitePath: `/invite/${inviteId}`,
      });
    }

    let guestData: GuestRecord | null = null;
    if (guestSnap?.exists) {
      guestData = guestRecordSchema.parse(guestSnap.data());
    } else if (groupSnap?.exists && memberSnap?.exists) {
      const group = groupSummarySchema.parse({
        ...groupSnap.data(),
        groupId: groupSnap.id,
      });
      const activeUids = group.activeMemberUids ?? group.memberUids;
      if (!activeUids.includes(args.actorUid)) {
        throw new HttpsError(
          "permission-denied",
          "Only active group members can invite guests in this group.",
        );
      }
      const member = groupMemberSchema.parse(memberSnap.data());
      if (member.kind !== "guest") {
        throw new HttpsError("failed-precondition", "This member already has a registered account.");
      }
      guestData = guestRecordSchema.parse({
        guestId: member.personId,
        displayName: member.displayName,
        createdBy: member.addedBy,
        groupIds: [group.groupId],
        claimedByUid: null,
        claimedAt: null,
        createdAt: member.joinedAt,
        updatedAt: now,
      });
    } else {
      throw new HttpsError("not-found", "Guest record not found.");
    }

    if (guestData.claimedByUid) {
      throw new HttpsError("already-exists", "This guest history has already been claimed.");
    }

    let groupName: string | null = null;
    const effectiveGroupId = input.groupId ?? guestData.groupIds[0] ?? null;
    if (!groupSnap && guestData.createdBy !== args.actorUid) {
      throw new HttpsError("permission-denied", "Only the creator or a group member can invite this guest.");
    }
    if (effectiveGroupId) {
      const selected = groupSnap ?? await tx.get(db.collection("groups").doc(effectiveGroupId));
      if (!selected.exists) {
        throw new HttpsError("not-found", "Group not found.");
      }
      const group = groupSummarySchema.parse({
        ...selected.data(),
        groupId: selected.id,
      });
      const activeUids = group.activeMemberUids ?? group.memberUids;
      if (!activeUids.includes(args.actorUid)) {
        throw new HttpsError(
          "permission-denied",
          "Only active group members can create a guest claim invitation.",
        );
      }
      if (group.archived) {
        throw new HttpsError("failed-precondition", "This group is archived and read-only.");
      }
      if (!guestData.groupIds.includes(group.groupId)) {
        throw new HttpsError("permission-denied", "This guest does not belong to this group.");
      }
      groupName = group.name;
    }

    // Send only to an existing account. Never expose the lookup result to the inviter.
    const invitedEmailLower = input.invitedEmail.trim().toLowerCase();
    const recipients = await tx.get(db.collection("users").where("emailLower", "==", invitedEmailLower).limit(1));
    await notify({
      recipientUids: recipients.docs.map((doc) => doc.id),
      actorUid: args.actorUid,
      kind: "group_invite",
      title: groupName ? "Group invitation" : "Guest invitation",
      body: `${actorName} invited you to claim your guest history${groupName ? " in " + groupName : ""}.`,
      scopeId: effectiveGroupId,
      relatedId: inviteId,
      nowIso: now,
    });
    if (!guestSnap?.exists) tx.set(guestRef!, guestData);
    tx.set(db.collection("invitations").doc(inviteId), {
      inviteId,
      kind: "guest_claim",
      createdBy: args.actorUid,
      createdByName: actorName,
      groupId: effectiveGroupId,
      groupName,
      guestId: guestData.guestId,
      guestName: guestData.displayName,
      invitedEmailLower,
      status: "pending",
      claimedByUid: null,
      claimedAt: null,
      createdAt: now,
      expiresAt: null,
    });

    return createInvitationResultSchema.parse({
      inviteId,
      kind: "guest_claim",
      invitePath: `/invite/${inviteId}`,
    });
  });
}
