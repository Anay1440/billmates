import { canonicalPairKey } from "@billmates/core";
import type { DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";

export function getActiveMemberUids(group: {
  memberUids: string[];
  activeMemberUids?: string[];
}): string[] {
  return group.activeMemberUids ?? group.memberUids;
}

export function friendshipRefForPair(actorUid: string, targetUid: string) {
  const { pairKey } = canonicalPairKey(actorUid, targetUid);
  return db.collection("friendships").doc(pairKey);
}

export function assertAcceptedFriendship(friendshipSnap: DocumentSnapshot | null) {
  if (!friendshipSnap?.exists || friendshipSnap.data()?.status !== "accepted") {
    throw new HttpsError(
      "failed-precondition",
      "You need to be friends with this person before adding them to a group.",
    );
  }
}
