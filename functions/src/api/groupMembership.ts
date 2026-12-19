import { isPersonalGroupId } from "@billmates/core";
import type { GroupMember, GroupSummary } from "@billmates/schemas";
import {
  addGroupMemberInputSchema,
  groupMemberSchema,
  groupSummarySchema,
  guestRecordSchema,
  updateGroupInputSchema,
} from "@billmates/schemas";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { randomUUID } from "node:crypto";
import { db } from "../admin";
import {
  assertAcceptedFriendship,
  friendshipRefForPair,
  getActiveMemberUids,
} from "../common/members";
import { parseInput } from "../common/auth";
export * from "./groupDeparture";

export async function executeUpdateGroup(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<GroupSummary> {
  const input = parseInput(updateGroupInputSchema, args.rawInput);
  if (isPersonalGroupId(input.groupId)) {
    throw new HttpsError(
      "failed-precondition",
      "The Personal group cannot be renamed or modified.",
    );
  }
  const now = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const groupRef = db.collection("groups").doc(input.groupId);
    const groupSnap = await tx.get(groupRef);
    if (!groupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    const group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    const activeUids = getActiveMemberUids(group);
    if (!activeUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "Only active group members can update group settings.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }

    const updated = groupSummarySchema.parse({
      ...group,
      name: input.name ?? group.name,
      defaultCurrency: input.defaultCurrency ?? group.defaultCurrency,
      simplifyDebts: input.simplifyDebts ?? group.simplifyDebts,
      activeMemberUids: activeUids,
      updatedAt: now,
    });
    tx.set(groupRef, updated);
    return updated;
  });
}

export async function executeAddGroupMember(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<{ group: GroupSummary; member: GroupMember }> {
  const input = parseInput(addGroupMemberInputSchema, args.rawInput);
  if (isPersonalGroupId(input.groupId)) {
    throw new HttpsError(
      "failed-precondition",
      "Nobody can be added to the Personal group.",
    );
  }
  const now = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const groupRef = db.collection("groups").doc(input.groupId);
    const balancesQuery = db.collection("balances").where("groupId", "==", input.groupId);
    const pairBalancesQuery = db.collection("pairBalances").where("groupId", "==", input.groupId);

    const targetProfileRef =
      input.member.kind === "user" ? db.collection("profiles").doc(input.member.uid) : null;
    const friendshipRef =
      input.member.kind === "user" && input.member.uid !== args.actorUid
        ? friendshipRefForPair(args.actorUid, input.member.uid)
        : null;

    const [groupSnap, membersSnap, balancesSnap, pairBalancesSnap, targetProfileSnap, friendshipSnap] =
      await Promise.all([
        tx.get(groupRef),
        tx.get(groupRef.collection("members")),
        tx.get(balancesQuery),
        tx.get(pairBalancesQuery),
        targetProfileRef ? tx.get(targetProfileRef) : Promise.resolve(null),
        friendshipRef ? tx.get(friendshipRef) : Promise.resolve(null),
      ]);

    if (!groupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    const group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    const activeUids = getActiveMemberUids(group);
    if (!activeUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "Only active group members can add members.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }

    const existingMembers = membersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));

    let savedMember: GroupMember;
    let addedUid: string | null = null;
    let newGuestDoc: ReturnType<typeof guestRecordSchema.parse> | null = null;

    if (input.member.kind === "user") {
      if (!targetProfileSnap?.exists) {
        throw new HttpsError("not-found", "User profile not found.");
      }
      const profile = targetProfileSnap.data() as Record<string, unknown>;
      const targetUid = targetProfileSnap.id;
      const existing = existingMembers.find((m) => m.uid === targetUid);
      if (existing && existing.status === "active") {
        return { group, member: existing };
      }
      if (targetUid !== args.actorUid) {
        assertAcceptedFriendship(friendshipSnap);
      }

      const personId = existing?.personId ?? targetUid;
      savedMember = groupMemberSchema.parse({
        personId,
        kind: "user",
        uid: targetUid,
        displayName: profile.displayName,
        username: profile.username ?? null,
        status: "active",
        joinedAt: existing?.joinedAt ?? now,
        leftAt: null,
        addedBy: args.actorUid,
      });
      addedUid = targetUid;
    } else {
      const personId = `guest_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
      savedMember = groupMemberSchema.parse({
        personId,
        kind: "guest",
        uid: null,
        displayName: input.member.displayName,
        username: null,
        status: "active",
        joinedAt: now,
        leftAt: null,
        addedBy: args.actorUid,
      });
      newGuestDoc = guestRecordSchema.parse({
        guestId: personId,
        displayName: input.member.displayName,
        createdBy: args.actorUid,
        groupIds: [group.groupId],
        claimedByUid: null,
        claimedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    const nextActiveUids = addedUid ? Array.from(new Set([...activeUids, addedUid])) : activeUids;
    const nextMemberUids = addedUid ? Array.from(new Set([...group.memberUids, addedUid])) : group.memberUids;
    const activeCount =
      existingMembers.filter((m) => m.status === "active" && m.personId !== savedMember.personId).length + 1;

    const updatedGroup = groupSummarySchema.parse({
      ...group,
      memberUids: nextMemberUids,
      activeMemberUids: nextActiveUids,
      memberCount: activeCount,
      updatedAt: now,
    });

    tx.set(groupRef, updatedGroup);
    tx.set(groupRef.collection("members").doc(savedMember.personId), savedMember);
    if (newGuestDoc) {
      tx.set(db.collection("guests").doc(newGuestDoc.guestId), newGuestDoc);
    }
    if (addedUid) {
      for (const balDoc of balancesSnap.docs) {
        tx.update(balDoc.ref, {
          authorizedUids: FieldValue.arrayUnion(addedUid),
        });
      }
      for (const pairDoc of pairBalancesSnap.docs) {
        tx.update(pairDoc.ref, {
          authorizedUids: FieldValue.arrayUnion(addedUid),
        });
      }
    }

    return { group: updatedGroup, member: savedMember };
  });
}
