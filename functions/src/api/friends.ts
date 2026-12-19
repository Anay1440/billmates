import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  claimInvitationInputSchema,
  invitationPreviewSchema,
  type InvitationPreview,
} from "@billmates/schemas";
import { db } from "../admin";
import { parseInput, requireVerifiedUser } from "../common/auth";
import {
  executeRemoveFriend,
  executeRespondFriendRequest,
  executeSendFriendRequest,
} from "./friendRequests";
import {
  executeClaimInvitation,
  executeCreateGuest,
  executeCreateInvitation,
  executeRemoveGuest,
} from "./invitations";

export {
  executeRemoveFriend,
  executeSendFriendRequest,
  executeRespondFriendRequest,
} from "./friendRequests";
export {
  executeCreateGuest,
  executeCreateInvitation,
  executeClaimInvitation,
  executeRemoveGuest,
} from "./invitations";

export const sendFriendRequest = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeSendFriendRequest({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const respondFriendRequest = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeRespondFriendRequest({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const removeFriend = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeRemoveFriend({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const createGuest = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeCreateGuest({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const removeGuest = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeRemoveGuest({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const createInvitation = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeCreateInvitation({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const getInvitationPreview = onCall(
  { invoker: "public" },
  async (request): Promise<InvitationPreview> => {
    requireVerifiedUser(request);
    const input = parseInput(claimInvitationInputSchema, request.data);
    const snap = await db.collection("invitations").doc(input.inviteId).get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Invitation not found.");
    }
    const data = snap.data() as Record<string, unknown>;
    return invitationPreviewSchema.parse({
      inviteId: snap.id,
      kind: data.kind,
      createdByName: data.createdByName,
      groupName: data.groupName ?? null,
      guestName: data.guestName ?? null,
      status: data.status,
      requiresMatchingEmail: data.kind === "guest_claim",
    });
  },
);

export const claimInvitation = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeClaimInvitation({
      actorUid: actor.uid,
      actorEmail: actor.email,
      rawInput: request.data,
    });
  },
);
