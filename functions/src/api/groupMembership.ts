import { isPersonalGroupId } from "@billmates/core";
import type { GroupMember, GroupSummary } from "@billmates/schemas";
import {
  addGroupMemberInputSchema,
  addGroupMembersInputSchema,
  groupMemberSchema,
  groupSummarySchema,
  guestRecordSchema,
  updateGroupInputSchema,
  type GroupMemberInput,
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
import { runNotifyingTransaction } from "../common/notify";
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

async function runAddGroupMembers(args: {
  actorUid: string;
  groupId: string;
  members: readonly GroupMemberInput[];
}): Promise<{ group: GroupSummary; members: GroupMember[] }> {
  if (isPersonalGroupId(args.groupId)) {
    throw new HttpsError(
      "failed-precondition",
      "Nobody can be added to the Personal group.",
    );
  }
  const now = new Date().toISOString();

  const requestedUserUids = Array.from(
    new Set(
      args.members
        .filter((m): m is { kind: "user"; uid: string } => m.kind === "user")
        .map((m) => m.uid),
    ),
  );
  const guestInputs = args.members.filter(
    (m): m is { kind: "guest"; displayName: string } => m.kind === "guest",
  );

  return runNotifyingTransaction(async (tx, notify) => {
    const groupRef = db.collection("groups").doc(args.groupId);
    const balancesQuery = db.collection("balances").where("groupId", "==", args.groupId);
    const pairBalancesQuery = db.collection("pairBalances").where("groupId", "==", args.groupId);

    const profileRefs = requestedUserUids.map((uid) => db.collection("profiles").doc(uid));
    const friendshipRefs = requestedUserUids.map((uid) =>
      uid !== args.actorUid ? friendshipRefForPair(args.actorUid, uid) : null,
    );

    const [groupSnap, membersSnap, balancesSnap, pairBalancesSnap, profileSnaps, friendshipSnaps] =
      await Promise.all([
        tx.get(groupRef),
        tx.get(groupRef.collection("members")),
        tx.get(balancesQuery),
        tx.get(pairBalancesQuery),
        Promise.all(profileRefs.map((ref) => tx.get(ref))),
        Promise.all(friendshipRefs.map((ref) => (ref ? tx.get(ref) : Promise.resolve(null)))),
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
    const savedMembers: GroupMember[] = [];
    const membersToWrite: GroupMember[] = [];
    const addedUids: string[] = [];
    const newGuestDocs: Array<ReturnType<typeof guestRecordSchema.parse>> = [];

    for (const [idx, profileSnap] of profileSnaps.entries()) {
      if (!profileSnap.exists) {
        throw new HttpsError("not-found", "User profile not found.");
      }
      const profile = profileSnap.data() as Record<string, unknown>;
      const targetUid = profileSnap.id;
      const existing = existingMembers.find((m) => m.uid === targetUid);
      if (existing && existing.status === "active") {
        savedMembers.push(existing);
        continue;
      }
      if (targetUid !== args.actorUid) {
        assertAcceptedFriendship(friendshipSnaps[idx] ?? null);
      }

      const personId = existing?.personId ?? targetUid;
      const memberDoc = groupMemberSchema.parse({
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
      savedMembers.push(memberDoc);
      membersToWrite.push(memberDoc);
      addedUids.push(targetUid);
    }

    for (const guest of guestInputs) {
      const personId = `guest_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
      const memberDoc = groupMemberSchema.parse({
        personId,
        kind: "guest",
        uid: null,
        displayName: guest.displayName,
        username: null,
        status: "active",
        joinedAt: now,
        leftAt: null,
        addedBy: args.actorUid,
      });
      savedMembers.push(memberDoc);
      membersToWrite.push(memberDoc);
      newGuestDocs.push(
        guestRecordSchema.parse({
          guestId: personId,
          displayName: guest.displayName,
          createdBy: args.actorUid,
          groupIds: [group.groupId],
          claimedByUid: null,
          claimedAt: null,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }

    if (membersToWrite.length === 0) {
      return { group, members: savedMembers };
    }

    const writtenPersonIds = new Set(membersToWrite.map((m) => m.personId));
    const nextActiveUids =
      addedUids.length > 0 ? Array.from(new Set([...activeUids, ...addedUids])) : activeUids;
    const nextMemberUids =
      addedUids.length > 0
        ? Array.from(new Set([...group.memberUids, ...addedUids]))
        : group.memberUids;
    const activeCount =
      existingMembers.filter((m) => m.status === "active" && !writtenPersonIds.has(m.personId))
        .length + membersToWrite.length;

    const updatedGroup = groupSummarySchema.parse({
      ...group,
      memberUids: nextMemberUids,
      activeMemberUids: nextActiveUids,
      memberCount: activeCount,
      updatedAt: now,
    });

    const actor = existingMembers.find((member) => member.uid === args.actorUid);
    const actorName = actor?.displayName ?? "A member";
    const added = membersToWrite.length === 1
      ? membersToWrite[0]!.displayName
      : `${membersToWrite.length} members`;
    const event = {
      actorUid: args.actorUid,
      kind: "group_member_added" as const,
      scopeId: group.groupId,
      relatedId: null,
      nowIso: now,
    };
    await notify({
      ...event,
      recipientUids: activeUids,
      title: "Group membership updated",
      body: `${actorName} added ${added} to ${group.name}.`,
    });
    await notify({
      ...event,
      recipientUids: addedUids,
      title: "Added to a group",
      body: `${actorName} added you to ${group.name}.`,
    });
    tx.set(groupRef, updatedGroup);
    for (const memberDoc of membersToWrite) {
      tx.set(groupRef.collection("members").doc(memberDoc.personId), memberDoc);
    }
    for (const guestDoc of newGuestDocs) {
      tx.set(db.collection("guests").doc(guestDoc.guestId), guestDoc);
    }
    if (addedUids.length > 0) {
      for (const balDoc of balancesSnap.docs) {
        tx.update(balDoc.ref, {
          authorizedUids: FieldValue.arrayUnion(...addedUids),
        });
      }
      for (const pairDoc of pairBalancesSnap.docs) {
        tx.update(pairDoc.ref, {
          authorizedUids: FieldValue.arrayUnion(...addedUids),
        });
      }
    }

    return { group: updatedGroup, members: savedMembers };
  });
}

export async function executeAddGroupMembers(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<{ group: GroupSummary; members: GroupMember[] }> {
  const input = parseInput(addGroupMembersInputSchema, args.rawInput);
  return runAddGroupMembers({
    actorUid: args.actorUid,
    groupId: input.groupId,
    members: input.members,
  });
}

export async function executeAddGroupMember(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<{ group: GroupSummary; member: GroupMember }> {
  const input = parseInput(addGroupMemberInputSchema, args.rawInput);
  const result = await runAddGroupMembers({
    actorUid: args.actorUid,
    groupId: input.groupId,
    members: [input.member],
  });
  return { group: result.group, member: result.members[0]! };
}
