import { createContext, useContext, type ReactNode } from "react";
import type { AuthContextValue } from "./AuthContextValue";
import { callBackend, formatFirebaseError } from "../common/authHelpers";
import {
  addComment,
  createAttachmentUpload,
  createSchedule,
  deleteAttachment,
  deleteSchedule,
  endSchedule,
  pauseSchedule,
  reauthenticateForDeletion,
  registerPushDevice,
  resumeSchedule,
  unregisterPushDevice,
  updateSchedule,
} from "./collaborationCommands";
import {
  approveMcpAction,
  approveMcpConsent,
  claimInvitation,
  createGuest,
  createInvitation,
  getInvitationPreview,
  getOAuthClientInfo,
  markNotificationRead,
  removeFriend,
  removeGuest,
  respondFriendRequest,
  revokeMcpConnection,
  sendFriendRequest,
} from "./connectionCommands";
import {
  addGroupMember,
  addGroupMembers,
  deleteGroup,
  dismissFormerGroup,
  archiveGroup,
  createExpense,
  createGroup,
  deleteExpense,
  deleteSettlement,
  discoverProfile,
  editExpense,
  editSettlement,
  leaveGroup,
  recordSettlement,
  removeGroupMember,
  unarchiveGroup,
  undoOperation,
  updateGroup,
} from "./ledgerCommands";
import {
  createImportJob,
  exportAccountData,
  getExchangeRates,
  getImportJob,
  previewImport,
  processImportJob,
  undoImportJob,
} from "./migrationCommands";
import { useAccountSession } from "./useAccountSession";
export { callBackend, formatFirebaseError };

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useAccountSession();
  const value: AuthContextValue = {
    ...session,
    discoverProfile,
    createGroup,
    updateGroup,
    addGroupMember,
    addGroupMembers,
    removeGroupMember,
    leaveGroup,
    deleteGroup,
    dismissFormerGroup,
    archiveGroup,
    unarchiveGroup,
    createExpense,
    editExpense,
    deleteExpense,
    recordSettlement,
    editSettlement,
    deleteSettlement,
    undoOperation,
    sendFriendRequest,
    respondFriendRequest,
    removeFriend,
    createGuest,
    removeGuest,
    createInvitation,
    getInvitationPreview,
    claimInvitation,
    approveMcpAction,
    markNotificationRead,
    getOAuthClientInfo,
    approveMcpConsent,
    revokeMcpConnection,
    createSchedule,
    updateSchedule,
    pauseSchedule,
    resumeSchedule,
    endSchedule,
    deleteSchedule,
    addComment,
    createAttachmentUpload,
    deleteAttachment,
    registerPushDevice,
    unregisterPushDevice,
    reauthenticateForDeletion,
    previewImport,
    createImportJob,
    undoImportJob,
    processImportJob,
    getImportJob,
    exportAccountData,
    getExchangeRates,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
