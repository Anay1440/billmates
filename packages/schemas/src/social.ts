import { z } from "zod";
import {
  currencyCodeSchema,
  displayNameSchema,
  publicProfileSchema,
} from "./account";
import {
  balanceRecordSchema,
  expenseImportSourceSchema,
  sourceChannelSchema,
} from "./expenses";

export const recordSettlementInputSchema = z.object({
  scopeType: z.enum(["group", "standalone"]).default("group"),
  groupId: z.string().trim().min(1).optional(),
  fromPersonId: z.string().trim().min(1),
  toPersonId: z.string().trim().min(1),
  amountMinor: z
    .number()
    .int("Amount must be an integer in minor units")
    .min(1, "Amount must be greater than zero")
    .max(999999999, "Amount exceeds supported maximum"),
  currency: currencyCodeSchema,
  note: z.string().trim().max(160).optional(),
  settlementDate: z.string().trim().min(1).optional(),
  retryKey: z.string().trim().min(1, "Retry key is required").max(128),
});
export type RecordSettlementInput = z.infer<typeof recordSettlementInputSchema>;

export const settlementSchema = z.object({
  version: z.number().int().positive().optional(),
  settlementId: z.string().min(1),
  scopeId: z.string().min(1),
  scopeType: z.enum(["group", "standalone"]),
  groupId: z.string().nullable(),
  groupName: z.string().nullable(),
  currency: currencyCodeSchema,
  fromPersonId: z.string().min(1),
  fromName: z.string().min(1),
  toPersonId: z.string().min(1),
  toName: z.string().min(1),
  amountMinor: z.number().int().min(1),
  note: z.string().nullable(),
  settlementDate: z.string(),
  importSource: expenseImportSourceSchema.optional(),
  authorizedUids: z.array(z.string().min(1)).min(1),
  status: z.enum(["active", "deleted"]),
  createdBy: z.string().min(1),
  createdByName: z.string().min(1),
  sourceChannel: sourceChannelSchema,
  sourceLabel: z.string().min(1),
  deletedAt: z.string().nullable().default(null),
  deletedBy: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SettlementRecord = z.infer<typeof settlementSchema>;

export const recordSettlementResultSchema = z.object({
  operationId: z.string().min(1),
  replayed: z.boolean(),
  settlement: settlementSchema,
  balances: z.array(balanceRecordSchema),
  receiptText: z.string().min(1),
});
export type RecordSettlementResult = z.infer<
  typeof recordSettlementResultSchema
>;

export const editSettlementInputSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    settlementId: z.string().trim().min(1),
    amountMinor: z
      .number()
      .int("Amount must be an integer in minor units")
      .min(1, "Amount must be greater than zero")
      .max(999999999, "Amount exceeds supported maximum")
      .optional(),
    note: z.string().trim().max(240).nullable().optional(),
    retryKey: z.string().trim().min(1, "Retry key is required").max(128),
  })
  .refine((d) => d.amountMinor !== undefined || d.note !== undefined, {
    message: "Provide an amount or note to update",
  });
export type EditSettlementInput = z.infer<typeof editSettlementInputSchema>;

export const deleteSettlementInputSchema = z.object({
  expectedVersion: z.number().int().positive(),
  settlementId: z.string().trim().min(1),
  retryKey: z.string().trim().min(1, "Retry key is required").max(128),
});
export type DeleteSettlementInput = z.infer<typeof deleteSettlementInputSchema>;

export const deleteSettlementResultSchema = z.object({
  operationId: z.string().min(1),
  replayed: z.boolean(),
  settlement: settlementSchema,
  receiptText: z.string().min(1),
});
export type DeleteSettlementResult = z.infer<
  typeof deleteSettlementResultSchema
>;

export const undoOperationInputSchema = z.object({
  operationId: z.string().trim().min(1),
  retryKey: z.string().trim().min(1).max(128).optional(),
});
export type UndoOperationInput = z.infer<typeof undoOperationInputSchema>;

export const undoOperationResultSchema = z.object({
  operationId: z.string().min(1),
  undoneOperationId: z.string().min(1),
  targetType: z.enum(["expense", "settlement"]),
  targetId: z.string().min(1),
  replayed: z.boolean(),
  receiptText: z.string().min(1),
});
export type UndoOperationResult = z.infer<typeof undoOperationResultSchema>;

export const friendshipStatusSchema = z.enum([
  "pending",
  "accepted",
  "declined",
]);
export type FriendshipStatus = z.infer<typeof friendshipStatusSchema>;

export const friendshipRecordSchema = z.object({
  pairId: z.string().min(1),
  pairUids: z.array(z.string().min(1)).length(2),
  senderUid: z.string().min(1),
  recipientUid: z.string().min(1),
  senderProfile: publicProfileSchema,
  recipientProfile: publicProfileSchema,
  status: friendshipStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type FriendshipRecord = z.infer<typeof friendshipRecordSchema>;

export const sendFriendRequestInputSchema = z.object({
  targetUid: z.string().trim().min(1).optional(),
  query: z.string().trim().min(1).max(160).optional(),
});
export type SendFriendRequestInput = z.infer<
  typeof sendFriendRequestInputSchema
>;

export const respondFriendRequestInputSchema = z.object({
  pairId: z.string().trim().min(1),
  decision: z.enum(["accept", "decline"]),
});
export type RespondFriendRequestInput = z.infer<
  typeof respondFriendRequestInputSchema
>;

export const removeFriendInputSchema = z.object({
  pairId: z.string().trim().min(1),
});
export type RemoveFriendInput = z.infer<typeof removeFriendInputSchema>;

export const removeFriendResultSchema = z.object({
  pairId: z.string().min(1),
  removed: z.boolean(),
});
export type RemoveFriendResult = z.infer<typeof removeFriendResultSchema>;

export const guestRecordSchema = z.object({
  guestId: z.string().min(1),
  displayName: z.string().min(1),
  createdBy: z.string().min(1),
  groupIds: z.array(z.string()).default([]),
  claimedByUid: z.string().nullable(),
  claimedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GuestRecord = z.infer<typeof guestRecordSchema>;

export const createGuestInputSchema = z.object({
  displayName: displayNameSchema,
  groupId: z.string().trim().min(1).optional(),
});
export type CreateGuestInput = z.infer<typeof createGuestInputSchema>;

export const removeGuestInputSchema = z.object({
  guestId: z.string().trim().min(1),
});
export type RemoveGuestInput = z.infer<typeof removeGuestInputSchema>;

export const removeGuestResultSchema = z.object({
  guestId: z.string().min(1),
  removed: z.boolean(),
});
export type RemoveGuestResult = z.infer<typeof removeGuestResultSchema>;

export const createInvitationInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("friend"),
  }),
  z.object({
    kind: z.literal("guest_claim"),
    guestId: z.string().trim().min(1),
    invitedEmail: z.string().trim().email("Enter a valid email address"),
    groupId: z.string().trim().min(1).optional(),
  }),
]);
export type CreateInvitationInput = z.infer<typeof createInvitationInputSchema>;

export const invitationPreviewSchema = z.object({
  inviteId: z.string().min(1),
  kind: z.enum(["friend", "guest_claim"]),
  createdByName: z.string().min(1),
  groupName: z.string().nullable(),
  guestName: z.string().nullable(),
  status: z.enum(["pending", "claimed", "revoked"]),
  requiresMatchingEmail: z.boolean(),
});
export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;

export const createInvitationResultSchema = z.object({
  inviteId: z.string().min(1),
  kind: z.enum(["friend", "guest_claim"]),
  invitePath: z.string().min(1),
});
export type CreateInvitationResult = z.infer<
  typeof createInvitationResultSchema
>;

export const claimInvitationInputSchema = z.object({
  inviteId: z.string().trim().min(1),
});
export type ClaimInvitationInput = z.infer<typeof claimInvitationInputSchema>;

export const claimInvitationResultSchema = z.object({
  inviteId: z.string().min(1),
  kind: z.enum(["friend", "guest_claim"]),
  guestId: z.string().nullable(),
  friendship: friendshipRecordSchema.nullable(),
  alreadyClaimed: z.boolean(),
  message: z.string().min(1),
});
export type ClaimInvitationResult = z.infer<typeof claimInvitationResultSchema>;

export const notificationRecordSchema = z.object({
  notificationId: z.string().min(1),
  recipientUid: z.string().min(1),
  kind: z.enum([
    "expense",
    "comment",
    "recurring_posted",
    "recurring_paused",
    "repayment",
    "friend_request",
    "friend_accepted",
    "group_invite",
    "expense_edited",
    "expense_deleted",
    "expense_restored",
    "repayment_edited",
    "repayment_deleted",
    "repayment_restored",
    "group_member_added",
    "group_member_removed",
    "group_member_left",
    "group_archived",
    "group_unarchived",
    "guest_claimed",
    "recurring_created",
    "recurring_edited",
    "recurring_resumed",
    "recurring_ended",
    "recurring_deleted",
  ]),
  title: z.string().min(1),
  body: z.string().min(1),
  scopeId: z.string().nullable(),
  relatedId: z.string().nullable(),
  eventOccurredAt: z.string().optional(),
  read: z.boolean(),
  createdAt: z.string(),
});
export type NotificationRecord = z.infer<typeof notificationRecordSchema>;
