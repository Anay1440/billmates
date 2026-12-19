import {
  claimInvitationResultSchema,
  createInvitationResultSchema,
  friendshipRecordSchema,
  guestRecordSchema,
  invitationPreviewSchema,
  mcpApprovalRecordSchema,
  removeFriendResultSchema,
  removeGuestResultSchema,
  type ApproveMcpActionInput,
  type ApproveMcpConsentInput,
  type ApproveMcpConsentResult,
  type ClaimInvitationInput,
  type ClaimInvitationResult,
  type CreateGuestInput,
  type CreateInvitationInput,
  type CreateInvitationResult,
  type FriendshipRecord,
  type GetOAuthClientInfoInput,
  type GuestRecord,
  type InvitationPreview,
  type McpApprovalRecord,
  type OAuthClientInfoResult,
  type RemoveFriendInput,
  type RemoveFriendResult,
  type RemoveGuestInput,
  type RemoveGuestResult,
  type RespondFriendRequestInput,
  type RevokeMcpConnectionInput,
  type SendFriendRequestInput,
} from "@billmates/schemas";
import { callBackend } from "../common/authHelpers";
export const sendFriendRequest = async (input: SendFriendRequestInput) => {
  const data = await callBackend<SendFriendRequestInput, FriendshipRecord>("sendFriendRequest", input);
  return friendshipRecordSchema.parse(data);
};
export const respondFriendRequest = async (input: RespondFriendRequestInput) => {
  const data = await callBackend<RespondFriendRequestInput, FriendshipRecord>("respondFriendRequest", input);
  return friendshipRecordSchema.parse(data);
};
export const removeFriend = async (input: RemoveFriendInput) => {
  const data = await callBackend<RemoveFriendInput, RemoveFriendResult>("removeFriend", input);
  return removeFriendResultSchema.parse(data);
};
export const createGuest = async (input: CreateGuestInput) => {
  const data = await callBackend<CreateGuestInput, GuestRecord>("createGuest", input);
  return guestRecordSchema.parse(data);
};
export const removeGuest = async (input: RemoveGuestInput) => {
  const data = await callBackend<RemoveGuestInput, RemoveGuestResult>("removeGuest", input);
  return removeGuestResultSchema.parse(data);
};
export const createInvitation = async (input: CreateInvitationInput) => {
  const data = await callBackend<CreateInvitationInput, CreateInvitationResult>("createInvitation", input);
  return createInvitationResultSchema.parse(data);
};
export const getInvitationPreview = async (input: ClaimInvitationInput) => {
  const data = await callBackend<ClaimInvitationInput, InvitationPreview>("getInvitationPreview", input);
  return invitationPreviewSchema.parse(data);
};
export const claimInvitation = async (input: ClaimInvitationInput) => {
  const data = await callBackend<ClaimInvitationInput, ClaimInvitationResult>("claimInvitation", input);
  return claimInvitationResultSchema.parse(data);
};
export const approveMcpAction = async (input: ApproveMcpActionInput) => {
  const data = await callBackend<ApproveMcpActionInput, McpApprovalRecord>("approveMcpAction", input);
  return mcpApprovalRecordSchema.parse(data);
};
export const markNotificationRead = (input: { notificationId?: string; markAll?: boolean }) =>
  callBackend<{ notificationId?: string; markAll?: boolean }, { updatedCount: number }>(
    "markNotificationRead",
    input,
  );
export const getOAuthClientInfo = (input: GetOAuthClientInfoInput) =>
  callBackend<GetOAuthClientInfoInput, OAuthClientInfoResult>("getOAuthClientInfo", input);
export const approveMcpConsent = (input: ApproveMcpConsentInput) =>
  callBackend<ApproveMcpConsentInput, ApproveMcpConsentResult>("approveMcpConsent", input);
export const revokeMcpConnection = (input: RevokeMcpConnectionInput) =>
  callBackend<RevokeMcpConnectionInput, { grantId: string; status: "revoked" }>("revokeMcpConnection", input);
