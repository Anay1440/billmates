import { randomUUID } from "node:crypto";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  createGroupInputSchema,
  createGroupResultSchema,
  groupMemberSchema,
  groupSummarySchema,
  guestRecordSchema,
  type GroupMember,
  type GroupSummary,
} from "@billmates/schemas";
import { db } from "../admin";
import { runNotifyingTransaction } from "../common/notify";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";
import { assertAcceptedFriendship, friendshipRefForPair } from "../common/members";
import {
  executeAddGroupMember,
  executeAddGroupMembers,
  executeLeaveGroup,
  executeRemoveGroupMember,
  executeUpdateGroup,
} from "./groupMembership";
import { executeArchiveGroup, executeUnarchiveGroup } from "./groupArchive";

export {
  executeUpdateGroup,
  executeAddGroupMember,
  executeAddGroupMembers,
  executeRemoveGroupMember,
  executeLeaveGroup,
} from "./groupMembership";
export { executeArchiveGroup, executeUnarchiveGroup } from "./groupArchive";

export async function executeCreateGroup(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<{ group: GroupSummary; members: GroupMember[] }> {
  const input = parseInput(createGroupInputSchema, args.rawInput);
  const now = new Date().toISOString();

  const extraUserUids = Array.from(
    new Set(
      input.members
        .filter((member) => member.kind === "user" && member.uid !== args.actorUid)
        .map((member) => (member as { kind: "user"; uid: string }).uid),
    ),
  );
  const guestInputs = input.members.filter(
    (member): member is { kind: "guest"; displayName: string } =>
      member.kind === "guest",
  );

  return runNotifyingTransaction(async (tx, notify) => {
    const callerRef = db.collection("users").doc(args.actorUid);
    const extraProfileRefs = extraUserUids.map((uid) =>
      db.collection("profiles").doc(uid),
    );
    const friendshipRefs = extraUserUids.map((uid) =>
      friendshipRefForPair(args.actorUid, uid),
    );

    const [callerSnap, extraProfileSnaps, friendshipSnaps] = await Promise.all([
      tx.get(callerRef),
      Promise.all(extraProfileRefs.map((ref) => tx.get(ref))),
      Promise.all(friendshipRefs.map((ref) => tx.get(ref))),
    ]);

    if (!callerSnap.exists || callerSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError(
        "failed-precondition",
        "Complete onboarding before creating a group.",
      );
    }
    assertAccountNotClosing(callerSnap.data() as Record<string, unknown>);

    const caller = callerSnap.data() as Record<string, unknown>;
    const defaultCurrency =
      input.defaultCurrency ?? (caller.defaultCurrency as string);

    const members: GroupMember[] = [
      groupMemberSchema.parse({
        personId: args.actorUid,
        kind: "user",
        uid: args.actorUid,
        displayName: caller.displayName,
        username: caller.username,
        status: "active",
        joinedAt: now,
        leftAt: null,
        addedBy: args.actorUid,
      }),
    ];

    for (const [idx, snap] of extraProfileSnaps.entries()) {
      if (!snap.exists) {
        throw new HttpsError(
          "not-found",
          "One or more selected members could not be found.",
        );
      }
      assertAcceptedFriendship(friendshipSnaps[idx] ?? null);
      const profile = snap.data() as Record<string, unknown>;
      members.push(
        groupMemberSchema.parse({
          personId: snap.id,
          kind: "user",
          uid: snap.id,
          displayName: profile.displayName,
          username: profile.username,
          status: "active",
          joinedAt: now,
          leftAt: null,
          addedBy: args.actorUid,
        }),
      );
    }

    const groupRef = db.collection("groups").doc();
    const guestDocs: Array<ReturnType<typeof guestRecordSchema.parse>> = [];

    for (const guest of guestInputs) {
      const personId = `guest_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
      members.push(
        groupMemberSchema.parse({
          personId,
          kind: "guest",
          uid: null,
          displayName: guest.displayName,
          username: null,
          status: "active",
          joinedAt: now,
          leftAt: null,
          addedBy: args.actorUid,
        }),
      );
      guestDocs.push(
        guestRecordSchema.parse({
          guestId: personId,
          displayName: guest.displayName,
          createdBy: args.actorUid,
          groupIds: [groupRef.id],
          claimedByUid: null,
          claimedAt: null,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }

    const memberUids = [args.actorUid, ...extraUserUids];

    const group = groupSummarySchema.parse({
      groupId: groupRef.id,
      name: input.name,
      defaultCurrency,
      simplifyDebts: input.simplifyDebts,
      archived: false,
      memberUids,
      activeMemberUids: memberUids,
      memberCount: members.length,
      createdBy: args.actorUid,
      createdAt: now,
      updatedAt: now,
    });

    await notify({
      recipientUids: extraUserUids,
      actorUid: args.actorUid,
      kind: "group_member_added",
      title: "Added to a group",
      body: `${caller.displayName} added you to ${group.name}.`,
      scopeId: group.groupId,
      relatedId: null,
      nowIso: now,
    });
    tx.set(groupRef, group);
    for (const member of members) {
      tx.set(groupRef.collection("members").doc(member.personId), member);
    }
    for (const guestDoc of guestDocs) {
      tx.set(db.collection("guests").doc(guestDoc.guestId), guestDoc);
    }

    return createGroupResultSchema.parse({ group, members });
  });
}

export const createGroup = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeCreateGroup({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const updateGroup = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeUpdateGroup({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const addGroupMember = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeAddGroupMember({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const addGroupMembers = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeAddGroupMembers({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const removeGroupMember = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeRemoveGroupMember({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const leaveGroup = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeLeaveGroup({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const archiveGroup = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeArchiveGroup({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const unarchiveGroup = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeUnarchiveGroup({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});
