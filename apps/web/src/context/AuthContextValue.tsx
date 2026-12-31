import {
  type AddCommentInput,
  type AddGroupMemberInput,
  type AddGroupMembersInput,
  type ApproveMcpActionInput,
  type ApproveMcpConsentInput,
  type ApproveMcpConsentResult,
  type ClaimInvitationInput,
  type ClaimInvitationResult,
  type CompleteOnboardingInput,
  type CreateAttachmentUploadInput,
  type CreateAttachmentUploadResult,
  type CreateExpenseInput,
  type CreateGroupInput,
  type CreateGroupResult,
  type CreateGuestInput,
  type CreateImportJobInput,
  type CreateImportJobResult,
  type CreateInvitationInput,
  type CreateInvitationResult,
  type CreateScheduleInput,
  type CreateScheduleResult,
  type DeleteAccountInput,
  type DeleteAccountResult,
  type DeleteAttachmentInput,
  type DeleteExpenseInput,
  type DeleteSettlementInput,
  type DeleteSettlementResult,
  type DiscoverProfileResult,
  type EditExpenseInput,
  type EditSettlementInput,
  type ExpenseCommandResult,
  type ExpenseCommentRecord,
  type ExportAccountDataInput,
  type ExportAccountDataResult,
  type FriendshipRecord,
  type GetExchangeRatesInput,
  type GetExchangeRatesResult,
  type GetImportJobInput,
  type GetOAuthClientInfoInput,
  type GroupActionInput,
  type GroupMember,
  type GroupSummary,
  type GuestRecord,
  type ImportJob,
  type ImportPreviewInput,
  type ImportPreviewResult,
  type InvitationPreview,
  type McpApprovalRecord,
  type OAuthClientInfoResult,
  type ProcessImportJobInput,
  type ProcessImportJobResult,
  type RecordSettlementInput,
  type RecordSettlementResult,
  type RecurringExpenseRecord,
  type RegisterPushDeviceInput,
  type RemoveFriendInput,
  type RemoveFriendResult,
  type RemoveGuestInput,
  type RemoveGuestResult,
  type RemoveGroupMemberInput,
  type RespondFriendRequestInput,
  type RevokeMcpConnectionInput,
  type ScheduleActionInput,
  type SendFriendRequestInput,
  type UndoOperationInput,
  type UndoOperationResult,
  type UnregisterPushDeviceInput,
  type UpdateGroupInput,
  type UpdateProfileInput,
  type UpdateScheduleInput,
  type UserAccount,
} from "@billmates/schemas";
import { type User } from "firebase/auth";

export interface AuthContextValue {
  authLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  accountLoading: boolean;
  accountSynced: boolean;
  accountRefreshing: boolean;
  firebaseUser: User | null;
  emailVerified: boolean;
  account: UserAccount | null;
  redirectHomeOnSignOut: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshVerification: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  completeOnboarding: (input: CompleteOnboardingInput) => Promise<UserAccount>;
  updateProfile: (input: UpdateProfileInput) => Promise<UserAccount>;
  discoverProfile: (query: string) => Promise<DiscoverProfileResult>;
  createGroup: (input: CreateGroupInput) => Promise<CreateGroupResult>;
  updateGroup: (input: UpdateGroupInput) => Promise<GroupSummary>;
  addGroupMember: (input: AddGroupMemberInput) => Promise<{ group: GroupSummary; member: GroupMember }>;
  addGroupMembers: (input: AddGroupMembersInput) => Promise<{ group: GroupSummary; members: GroupMember[] }>;
  removeGroupMember: (input: RemoveGroupMemberInput) => Promise<{ group: GroupSummary; member: GroupMember }>;
  leaveGroup: (input: GroupActionInput) => Promise<{ group: GroupSummary; member: GroupMember }>;
  deleteGroup: (input: GroupActionInput) => Promise<GroupActionInput>;
  dismissFormerGroup: (input: GroupActionInput) => Promise<{ groupId: string; purgeScheduled: boolean }>;
  archiveGroup: (input: GroupActionInput) => Promise<GroupSummary>;
  unarchiveGroup: (input: GroupActionInput) => Promise<GroupSummary>;
  createExpense: (input: CreateExpenseInput) => Promise<ExpenseCommandResult>;
  editExpense: (input: EditExpenseInput) => Promise<ExpenseCommandResult>;
  deleteExpense: (input: DeleteExpenseInput) => Promise<ExpenseCommandResult>;
  recordSettlement: (input: RecordSettlementInput) => Promise<RecordSettlementResult>;
  editSettlement: (input: EditSettlementInput) => Promise<RecordSettlementResult>;
  deleteSettlement: (input: DeleteSettlementInput) => Promise<DeleteSettlementResult>;
  undoOperation: (input: UndoOperationInput) => Promise<UndoOperationResult>;
  sendFriendRequest: (input: SendFriendRequestInput) => Promise<FriendshipRecord>;
  respondFriendRequest: (input: RespondFriendRequestInput) => Promise<FriendshipRecord>;
  removeFriend: (input: RemoveFriendInput) => Promise<RemoveFriendResult>;
  createGuest: (input: CreateGuestInput) => Promise<GuestRecord>;
  removeGuest: (input: RemoveGuestInput) => Promise<RemoveGuestResult>;
  createInvitation: (input: CreateInvitationInput) => Promise<CreateInvitationResult>;
  getInvitationPreview: (input: ClaimInvitationInput) => Promise<InvitationPreview>;
  claimInvitation: (input: ClaimInvitationInput) => Promise<ClaimInvitationResult>;
  approveMcpAction: (input: ApproveMcpActionInput) => Promise<McpApprovalRecord>;
  markNotificationRead: (input: {
    notificationId?: string;
    markAll?: boolean;
  }) => Promise<{ updatedCount: number }>;
  getOAuthClientInfo: (input: GetOAuthClientInfoInput) => Promise<OAuthClientInfoResult>;
  approveMcpConsent: (input: ApproveMcpConsentInput) => Promise<ApproveMcpConsentResult>;
  revokeMcpConnection: (input: RevokeMcpConnectionInput) => Promise<{ grantId: string; status: "revoked" }>;
  createSchedule: (input: CreateScheduleInput) => Promise<CreateScheduleResult>;
  updateSchedule: (input: UpdateScheduleInput) => Promise<RecurringExpenseRecord>;
  pauseSchedule: (input: ScheduleActionInput) => Promise<RecurringExpenseRecord>;
  resumeSchedule: (input: ScheduleActionInput) => Promise<RecurringExpenseRecord>;
  endSchedule: (input: ScheduleActionInput) => Promise<RecurringExpenseRecord>;
  deleteSchedule: (input: ScheduleActionInput) => Promise<{ deleted: true; scheduleId: string }>;
  addComment: (input: AddCommentInput) => Promise<ExpenseCommentRecord>;
  createAttachmentUpload: (input: CreateAttachmentUploadInput) => Promise<CreateAttachmentUploadResult>;
  deleteAttachment: (input: DeleteAttachmentInput) => Promise<{ deleted: true; attachmentId: string }>;
  registerPushDevice: (
    input: RegisterPushDeviceInput,
  ) => Promise<{ registered: boolean; pushOptIn: boolean }>;
  unregisterPushDevice: (input: UnregisterPushDeviceInput) => Promise<{ unregistered: boolean }>;
  reauthenticateForDeletion: (password?: string) => Promise<void>;
  deleteAccount: (input: DeleteAccountInput) => Promise<DeleteAccountResult>;
  previewImport: (input: ImportPreviewInput) => Promise<ImportPreviewResult>;
  createImportJob: (input: CreateImportJobInput) => Promise<CreateImportJobResult>;
  undoImportJob: (input: ProcessImportJobInput) => Promise<ProcessImportJobResult>;
  processImportJob: (input: ProcessImportJobInput) => Promise<ProcessImportJobResult>;
  getImportJob: (input: GetImportJobInput) => Promise<ImportJob>;
  exportAccountData: (input: ExportAccountDataInput) => Promise<ExportAccountDataResult>;
  getExchangeRates: (input: GetExchangeRatesInput) => Promise<GetExchangeRatesResult>;
}
