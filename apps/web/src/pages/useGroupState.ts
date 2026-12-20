import { type CurrencyCode } from "@billmates/core";
import {
  type BalanceRecord,
  type ExpenseRecord,
  type GroupMember,
  type ImportJobSummary,
  type PairBalanceRecord,
  type RecurringExpenseRecord,
  type SettlementRecord,
} from "@billmates/schemas";
import { type QuerySnapshot } from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useExchangeRates } from "../common/useExchangeRates";
import { isActiveGroupMember } from "../common/groupFilters";
import { isPersonalGroupId, withPersonalGroup } from "../common/personalGroup";
import { useAppShell } from "../components/AppShell";
import { useAuth } from "../context/AuthContext";
import { useOffline } from "../offline/OfflineContext";
import { resolveGroupView } from "../utils/groupView";
import { DEFAULT_LEDGER_FILTERS, type LedgerFilters } from "../common/ledgerEntries";
import { PendingMember } from "./GroupsPageShared";

export type GroupSettingsSection = "settings" | "members" | "import-export" | "recurring";

export function useGroupState({
  settings = false,
  settingsSection = "settings",
}: {
  settings?: boolean;
  settingsSection?: GroupSettingsSection;
}) {
  const navigate = useNavigate();
  const { groupId } = useParams<{ groupId?: string }>();
  const [searchParams] = useSearchParams();
  const { account, friends, groups, groupsLoading, openAddExpense } = useAppShell();
  const {
    createGroup,
    updateGroup,
    addGroupMember,
    addGroupMembers,
    removeGroupMember,
    leaveGroup,
    archiveGroup,
    unarchiveGroup,
    createInvitation,
    discoverProfile,
  } = useAuth();

  const displayGroups = withPersonalGroup(account, groups);
  const { createOpen, selectedGroup } = resolveGroupView(displayGroups, groupId, searchParams.get("create"));
  const isPersonalGroup = selectedGroup ? isPersonalGroupId(selectedGroup.groupId) : false;

  const isActiveMember = selectedGroup ? isActiveGroupMember(selectedGroup, account.uid) : false;

  const { isOnline, pendingDrafts, syncing, recordSnapshot, syncNow, retryNeedsReviewDraft, discardDraft } =
    useOffline();

  const [members, setMembers] = useState<GroupMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [obligations, setObligations] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [ledgerFilters, setLedgerFilters] = useState<LedgerFilters>(DEFAULT_LEDGER_FILTERS);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const historyVersion = useRef(0);
  const [page, setPage] = useState<QuerySnapshot | null>(null);
  const [older, setOlder] = useState<ExpenseRecord[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [groupBalances, setGroupBalances] = useState<BalanceRecord[]>([]);
  const [pairBalances, setPairBalances] = useState<PairBalanceRecord[]>([]);
  const displayGroupCurrency = selectedGroup?.defaultCurrency ?? account.defaultCurrency;
  const hasForeignGroupCurrency =
    Boolean(selectedGroup) &&
    (groupBalances.some((b) => b.netMinor !== 0 && b.currency !== displayGroupCurrency) ||
      pairBalances.some((p) => p.amountMinor !== 0 && p.currency !== displayGroupCurrency));
  const { rateInfo: groupRateInfo } = useExchangeRates(
    account.uid,
    displayGroupCurrency,
    hasForeignGroupCurrency,
  );
  const [groupExpenses, setGroupExpenses] = useState<ExpenseRecord[]>([]);
  const [groupSettlements, setGroupSettlements] = useState<SettlementRecord[]>([]);
  const [groupSchedules, setGroupSchedules] = useState<RecurringExpenseRecord[]>([]);
  const [resumableImportJob, setResumableImportJob] = useState<ImportJobSummary | null>(null);

  // Create group form state
  const [groupName, setGroupName] = useState("");
  const [groupCurrency, setGroupCurrency] = useState<CurrencyCode>(account.defaultCurrency);
  const [simplifyDebts, setSimplifyDebts] = useState(true);
  const [pendingMembers, setPendingMembers] = useState<PendingMember[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Manage existing group state

  const settingsOpen = settings && isActiveMember;
  const activeSettingsSection: GroupSettingsSection =
    settingsOpen && (!isPersonalGroup || settingsSection === "recurring")
      ? settingsSection
      : "settings";
  const [editName, setEditName] = useState("");
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>(account.defaultCurrency);
  const [editSimplifyDebts, setEditSimplifyDebts] = useState(true);
  useEffect(() => {
    setEditName(selectedGroup?.name ?? "");
    setEditCurrency(selectedGroup?.defaultCurrency ?? account.defaultCurrency);
    setEditSimplifyDebts(selectedGroup?.simplifyDebts ?? true);
  }, [
    selectedGroup?.groupId,
    selectedGroup?.name,
    selectedGroup?.defaultCurrency,
    selectedGroup?.simplifyDebts,
    account.defaultCurrency,
    settingsOpen,
  ]);
  const [manageError, setManageError] = useState<string | null>(null);
  const [manageBusy, setManageBusy] = useState(false);
  const [manageAction, setManageAction] = useState<string | null>(null);

  // Guest invitation modal state
  const [inviteGuestTarget, setInviteGuestTarget] = useState<GroupMember | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Modals: settle, expense detail, destructive confirmations
  const [settleOpen, setSettleOpen] = useState(false);
  const [inspectedExpense, setInspectedExpense] = useState<ExpenseRecord | null>(null);
  const [inspectedSettlement, setInspectedSettlement] = useState<SettlementRecord | null>(null);
  const [confirmState, setConfirmState] = useState<
    { kind: "archive" } | { kind: "leave" } | { kind: "remove"; member: GroupMember } | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const gid = selectedGroup?.groupId;
  return {
    settings,
    navigate,
    groupId,
    account,
    friends,
    groups,
    displayGroups,
    groupsLoading,
    openAddExpense,
    createGroup,
    updateGroup,
    addGroupMember,
    addGroupMembers,
    removeGroupMember,
    leaveGroup,
    archiveGroup,
    unarchiveGroup,
    createInvitation,
    discoverProfile,
    createOpen,
    selectedGroup,
    isPersonalGroup,
    isActiveMember,
    isOnline,
    pendingDrafts,
    syncing,
    recordSnapshot,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    members,
    setMembers,
    membersLoading,
    setMembersLoading,
    obligations,
    setObligations,
    searchOpen,
    setSearchOpen,
    searchButton,
    search,
    setSearch,
    ledgerFilters,
    setLedgerFilters,
    filterSheetOpen,
    setFilterSheetOpen,
    historyVersion,
    page,
    setPage,
    older,
    setOlder,
    loadingMore,
    setLoadingMore,
    loadError,
    setLoadError,
    groupBalances,
    setGroupBalances,
    pairBalances,
    setPairBalances,
    groupRateInfo,
    groupExpenses,
    setGroupExpenses,
    groupSettlements,
    setGroupSettlements,
    groupSchedules,
    setGroupSchedules,
    resumableImportJob,
    setResumableImportJob,
    groupName,
    setGroupName,
    groupCurrency,
    setGroupCurrency,
    simplifyDebts,
    setSimplifyDebts,
    pendingMembers,
    setPendingMembers,
    formError,
    setFormError,
    submitting,
    setSubmitting,
    settingsOpen,
    settingsSection: activeSettingsSection,
    editName,
    setEditName,
    editCurrency,
    setEditCurrency,
    editSimplifyDebts,
    setEditSimplifyDebts,
    manageError,
    setManageError,
    manageBusy,
    setManageBusy,
    manageAction,
    setManageAction,
    inviteGuestTarget,
    setInviteGuestTarget,
    inviteEmail,
    setInviteEmail,
    createdInviteUrl,
    setCreatedInviteUrl,
    inviteBusy,
    setInviteBusy,
    inviteError,
    setInviteError,
    settleOpen,
    setSettleOpen,
    inspectedExpense,
    setInspectedExpense,
    inspectedSettlement,
    setInspectedSettlement,
    confirmState,
    setConfirmState,
    confirmBusy,
    setConfirmBusy,
    confirmError,
    setConfirmError,
    gid,
  };
}
