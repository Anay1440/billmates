import { HttpsError } from "firebase-functions/v2/https";
import { canonicalPairKey, normalizeUsername } from "@billmates/core";
import {
  friendshipRecordSchema,
  notificationRecordSchema,
  publicProfileSchema,
  removeFriendInputSchema,
  removeFriendResultSchema,
  respondFriendRequestInputSchema,
  sendFriendRequestInputSchema,
  type FriendshipRecord,
  type RemoveFriendResult,
} from "@billmates/schemas";
import { db } from "../admin";
import { parseInput } from "../common/auth";

export function toProfile(uid: string, data: Record<string, unknown>) {
  return publicProfileSchema.parse({
    uid,
    displayName: data.displayName,
    username: data.username,
    // Resolve the current picture when displaying the friendship.
    avatarUrl: null,
  });
}

async function resolveUidByQuery(rawQuery: string): Promise<string | null> {
  const trimmed = rawQuery.trim();
  const lower = trimmed.toLowerCase();
  if (trimmed.includes("@") && !trimmed.startsWith("@")) {
    const snap = await db
      .collection("users")
      .where("emailLower", "==", lower)
      .limit(1)
      .get();
    return snap.docs[0]?.id ?? null;
  }
  const usernameLower = normalizeUsername(trimmed);
  if (!usernameLower) return null;
  const usernameSnap = await db
    .collection("usernames")
    .doc(usernameLower)
    .get();
  const uid = usernameSnap.data()?.uid;
  return typeof uid === "string" ? uid : null;
}

export async function executeSendFriendRequest(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<FriendshipRecord> {
  const input = parseInput(sendFriendRequestInputSchema, args.rawInput);
  let targetUid = input.targetUid ?? null;
  if (!targetUid && input.query) {
    targetUid = await resolveUidByQuery(input.query);
  }
  if (!targetUid) {
    throw new HttpsError(
      "not-found",
      "No verified BillMates user matched that lookup.",
    );
  }
  if (targetUid === args.actorUid) {
    throw new HttpsError(
      "invalid-argument",
      "You cannot send a friend request to yourself.",
    );
  }

  const { pairKey, personLow, personHigh } = canonicalPairKey(
    args.actorUid,
    targetUid,
  );
  const now = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const friendshipRef = db.collection("friendships").doc(pairKey);
    const senderProfileRef = db.collection("profiles").doc(args.actorUid);
    const targetProfileRef = db.collection("profiles").doc(targetUid!);

    const [friendshipSnap, senderSnap, targetSnap] = await Promise.all([
      tx.get(friendshipRef),
      tx.get(senderProfileRef),
      tx.get(targetProfileRef),
    ]);

    if (!senderSnap.exists) {
      throw new HttpsError(
        "failed-precondition",
        "Complete onboarding before adding friends.",
      );
    }
    if (!targetSnap.exists) {
      throw new HttpsError("not-found", "Target user profile not found.");
    }

    if (friendshipSnap.exists) {
      const existing = friendshipRecordSchema.parse(friendshipSnap.data());
      if (existing.status === "accepted") {
        return existing;
      }
      if (existing.status === "pending") {
        if (existing.senderUid === args.actorUid) {
          return existing;
        }
        throw new HttpsError(
          "failed-precondition",
          "You already have an incoming friend request from this person. Accept it instead.",
        );
      }
    }

    const senderProfile = toProfile(
      args.actorUid,
      senderSnap.data() as Record<string, unknown>,
    );
    const recipientProfile = toProfile(
      targetUid!,
      targetSnap.data() as Record<string, unknown>,
    );

    const record = friendshipRecordSchema.parse({
      pairId: pairKey,
      pairUids: [personLow, personHigh],
      senderUid: args.actorUid,
      recipientUid: targetUid!,
      senderProfile,
      recipientProfile,
      status: "pending",
      createdAt: friendshipSnap.exists
        ? String(friendshipSnap.data()?.createdAt ?? now)
        : now,
      updatedAt: now,
    });

    const notifRef = db.collection("notifications").doc();
    const notif = notificationRecordSchema.parse({
      notificationId: notifRef.id,
      recipientUid: targetUid!,
      kind: "friend_request",
      title: "New friend request",
      body: `${senderProfile.displayName} (@${senderProfile.username}) sent you a friend request.`,
      scopeId: null,
      relatedId: pairKey,
      read: false,
      createdAt: now,
    });

    tx.set(friendshipRef, record);
    tx.set(notifRef, notif);
    return record;
  });
}

export async function executeRespondFriendRequest(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<FriendshipRecord> {
  const input = parseInput(respondFriendRequestInputSchema, args.rawInput);
  const now = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const friendshipRef = db.collection("friendships").doc(input.pairId);
    const snap = await tx.get(friendshipRef);
    if (!snap.exists) {
      throw new HttpsError("not-found", "Friend request not found.");
    }
    const existing = friendshipRecordSchema.parse(snap.data());
    if (existing.recipientUid !== args.actorUid) {
      throw new HttpsError(
        "permission-denied",
        "Only the recipient can accept or decline a friend request.",
      );
    }

    if (existing.status === "accepted" && input.decision === "accept") {
      return existing;
    }
    if (existing.status !== "pending") {
      throw new HttpsError(
        "failed-precondition",
        `This friend request is already ${existing.status}.`,
      );
    }

    const nextStatus = input.decision === "accept" ? "accepted" : "declined";
    const updated = friendshipRecordSchema.parse({
      ...existing,
      status: nextStatus,
      updatedAt: now,
    });

    tx.set(friendshipRef, updated);
    if (nextStatus === "accepted") {
      const notifRef = db.collection("notifications").doc();
      tx.set(
        notifRef,
        notificationRecordSchema.parse({
          notificationId: notifRef.id,
          recipientUid: existing.senderUid,
          kind: "friend_accepted",
          title: "Friend request accepted",
          body: `${existing.recipientProfile.displayName} accepted your friend request.`,
          scopeId: null,
          relatedId: existing.pairId,
          read: false,
          createdAt: now,
        }),
      );
    }

    return updated;
  });
}

export async function executeRemoveFriend(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<RemoveFriendResult> {
  const input = parseInput(removeFriendInputSchema, args.rawInput);

  return db.runTransaction(async (tx) => {
    const friendshipRef = db.collection("friendships").doc(input.pairId);
    const snap = await tx.get(friendshipRef);
    if (!snap.exists) {
      throw new HttpsError("not-found", "Friendship not found.");
    }
    const existing = friendshipRecordSchema.parse(snap.data());
    if (!existing.pairUids.includes(args.actorUid)) {
      throw new HttpsError(
        "permission-denied",
        "Only members of this friendship can remove it.",
      );
    }
    if (existing.status !== "accepted") {
      throw new HttpsError(
        "failed-precondition",
        "Only accepted friends can be removed.",
      );
    }

    tx.delete(friendshipRef);
    return removeFriendResultSchema.parse({
      pairId: input.pairId,
      removed: true,
    });
  });
}
