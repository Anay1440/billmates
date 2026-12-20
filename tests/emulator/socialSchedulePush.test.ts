import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { adminMessaging, db } from "../../functions/src/admin";
import {
  executeRespondFriendRequest,
  executeSendFriendRequest,
} from "../../functions/src/api/friendRequests";
import {
  executeClaimInvitation,
  executeCreateInvitation,
} from "../../functions/src/api/invitations";
import { executeCreateGroup } from "../../functions/src/api/groups";
import { executeCreateSchedule } from "../../functions/src/api/recurringCreate";
import {
  executeDeleteSchedule,
  executeEndSchedule,
  executePauseSchedule,
  executeResumeSchedule,
  executeUpdateSchedule,
} from "../../functions/src/api/recurringManage";

afterEach(() => vi.restoreAllMocks());

async function fixtures() {
  if (!process.env.FIRESTORE_EMULATOR_HOST)
    throw new Error("Requires Firestore emulator");
  const send = vi
    .spyOn(adminMessaging, "sendEachForMulticast")
    .mockResolvedValue({
      responses: [],
      successCount: 1,
      failureCount: 0,
    });
  const batch = db.batch();
  function register(displayName: string) {
    const uid = randomUUID();
    const profile = {
      uid,
      displayName,
      username: displayName.toLowerCase(),
      avatarUrl: null,
    };
    const user = db.collection("users").doc(uid);
    batch.set(db.collection("profiles").doc(uid), profile);
    batch.set(user, {
      ...profile,
      accountStatus: "active",
      onboardingCompleted: true,
      defaultCurrency: "INR",
      pushOptIn: true,
    });
    batch.set(user.collection("devices").doc("test"), {
      token: uid,
      updatedAt: new Date().toISOString(),
    });
    return uid;
  }
  const actorUid = register("Alex");
  const friend = register("Sam");
  const observer = register("Taylor");
  await batch.commit();
  return { actorUid, friend, observer, send };
}

it("pushes requests, acceptances and friend link claims once per new event", async () => {
  const { actorUid, friend, observer, send } = await fixtures();
  const request = { actorUid, rawInput: { targetUid: friend } };
  const { pairId } = await executeSendFriendRequest(request);
  await executeSendFriendRequest(request);
  const accept = { actorUid: friend, rawInput: { pairId, decision: "accept" } };
  await executeRespondFriendRequest(accept);
  await executeRespondFriendRequest(accept);
  const { inviteId } = await executeCreateInvitation({
    actorUid,
    rawInput: { kind: "friend" },
  });
  const claim = {
    actorUid: observer,
    actorEmail: null,
    rawInput: { inviteId },
  };
  const { friendship } = await executeClaimInvitation(claim);
  await executeClaimInvitation(claim);
  expect(
    send.mock.calls.map(([m]) => [m.tokens, m.data?.kind, m.data?.relatedId]),
  ).toEqual([
    [[friend], "friend_request", pairId],
    [[actorUid], "friend_accepted", pairId],
    [[actorUid], "friend_request", friendship?.pairId],
  ]);
  const records = await db
    .collection("notifications")
    .where("relatedId", "==", pairId)
    .get();
  expect(records.size).toBe(2);
}, 30_000);

it("sends schedule changes only to other participants and skips retries and private schedules", async () => {
  const { actorUid, friend, observer, send } = await fixtures();
  for (const uid of [friend, observer]) {
    const { pairId } = await executeSendFriendRequest({
      actorUid,
      rawInput: { targetUid: uid },
    });
    await executeRespondFriendRequest({
      actorUid: uid,
      rawInput: { pairId, decision: "accept" },
    });
  }
  const { group } = await executeCreateGroup({
    actorUid,
    rawInput: {
      name: "Shared flat",
      defaultCurrency: "INR",
      members: [friend, observer].map((uid) => ({ kind: "user", uid })),
    },
  });
  send.mockClear();
  const source = { channel: "web" as const, clientName: "Web", grantId: null };
  const rawInput = {
    groupId: group.groupId,
    scopeType: "group",
    payerId: actorUid,
    participantIds: [actorUid, friend],
    amountMinor: 12200,
    description: "Internet bill",
    frequency: "monthly",
    firstDate: "2099-01-01",
    retryKey: randomUUID(),
  };
  const create = { actorUid, rawInput, source };
  const {
    schedule: { scheduleId },
  } = await executeCreateSchedule(create);
  await executeCreateSchedule(create);
  const edit = { actorUid, rawInput: { scheduleId, description: "Broadband" } };
  await executeUpdateSchedule(edit);
  await executeUpdateSchedule(edit);
  const action = { actorUid, rawInput: { scheduleId } };
  await executePauseSchedule(action);
  await executePauseSchedule(action);
  await executeResumeSchedule(action);
  await executeEndSchedule(action);
  await executeDeleteSchedule(action);
  const expected = [
    "created",
    "edited",
    "paused",
    "resumed",
    "ended",
    "deleted",
  ].map((s) => "recurring_" + s);
  expect(
    send.mock.calls.map(([m]) => [m.tokens, m.data?.kind, m.data?.relatedId]),
  ).toEqual(expected.map((kind) => [[friend], kind, scheduleId]));
  const records = await db
    .collection("notifications")
    .where("relatedId", "==", scheduleId)
    .get();
  expect(records.docs.map((d) => d.get("kind")).sort()).toEqual(
    expected.sort(),
  );
  send.mockClear();
  await executeCreateSchedule({
    actorUid,
    source,
    rawInput: {
      scopeType: "personal",
      amountMinor: 2200,
      description: "Private",
      frequency: "weekly",
      firstDate: "2099-01-01",
      retryKey: randomUUID(),
    },
  });
  expect(send).not.toHaveBeenCalled();
  await executeCreateSchedule({
    actorUid,
    source,
    rawInput: {
      ...rawInput,
      groupId: undefined,
      scopeType: "standalone",
      retryKey: randomUUID(),
    },
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]?.[0].data?.scopeId).toBe("standalone_" + actorUid);
}, 30_000);
