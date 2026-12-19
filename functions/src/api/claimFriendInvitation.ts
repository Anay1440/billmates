import { canonicalPairKey } from "@billmates/core";
import {
  claimInvitationResultSchema,
  friendshipRecordSchema,
  notificationRecordSchema,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { toProfile } from "./friendRequests";

export async function claimFriendInvitation({
  invite,
  args,
  tx,
  input,
  now,
}: {
  invite: Record<string, unknown>;
  args: { actorUid: string; actorEmail: string | null; rawInput: unknown };
  tx: FirebaseFirestore.Transaction;
  input: { inviteId: string };
  now: string;
}) {
  const inviterUid = String(invite.createdBy);
  if (inviterUid === args.actorUid) {
    throw new HttpsError("invalid-argument", "You cannot claim your own friend invitation.");
  }
  const { pairKey, personLow, personHigh } = canonicalPairKey(args.actorUid, inviterUid);
  const friendshipRef = db.collection("friendships").doc(pairKey);
  const [friendshipSnap, actorProfSnap, inviterProfSnap] = await Promise.all([
    tx.get(friendshipRef),
    tx.get(db.collection("profiles").doc(args.actorUid)),
    tx.get(db.collection("profiles").doc(inviterUid)),
  ]);
  if (!actorProfSnap.exists || !inviterProfSnap.exists) {
    throw new HttpsError("not-found", "User profile not found.");
  }

  if (friendshipSnap.exists) {
    const existing = friendshipRecordSchema.parse(friendshipSnap.data());
    if (existing.status === "accepted") {
      return claimInvitationResultSchema.parse({
        inviteId: input.inviteId,
        kind: "friend",
        guestId: null,
        friendship: existing,
        alreadyClaimed: true,
        message: `You are already friends with ${existing.senderUid === inviterUid ? existing.senderProfile.displayName : existing.recipientProfile.displayName}.`,
      });
    }
    if (existing.status === "pending") {
      return claimInvitationResultSchema.parse({
        inviteId: input.inviteId,
        kind: "friend",
        guestId: null,
        friendship: existing,
        alreadyClaimed: false,
        message:
          existing.recipientUid === args.actorUid
            ? "Friend request is waiting for your acceptance in Friends."
            : "Pending friend request sent. Waiting for acceptance.",
      });
    }
  }

  const senderProfile = toProfile(args.actorUid, actorProfSnap.data() as Record<string, unknown>);
  const recipientProfile = toProfile(inviterUid, inviterProfSnap.data() as Record<string, unknown>);
  const friendship = friendshipRecordSchema.parse({
    pairId: pairKey,
    pairUids: [personLow, personHigh],
    senderUid: args.actorUid,
    recipientUid: inviterUid,
    senderProfile,
    recipientProfile,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  });

  const notifRef = db.collection("notifications").doc();
  tx.set(friendshipRef, friendship);
  tx.set(
    notifRef,
    notificationRecordSchema.parse({
      notificationId: notifRef.id,
      recipientUid: inviterUid,
      kind: "friend_request",
      title: "New friend request",
      body: `${senderProfile.displayName} (@${senderProfile.username}) requested to connect via your friend link.`,
      scopeId: null,
      relatedId: pairKey,
      read: false,
      createdAt: now,
    }),
  );

  return claimInvitationResultSchema.parse({
    inviteId: input.inviteId,
    kind: "friend",
    guestId: null,
    friendship,
    alreadyClaimed: false,
    message: `Friend request sent to ${recipientProfile.displayName}.`,
  });
}
