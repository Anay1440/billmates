import { useSheetViewport } from "./useSheetViewport";
import { type CurrencyCode, type RecurrenceFrequency } from "@billmates/core";
import {
  type ExpenseAttachmentRecord,
  type ExpenseRecord,
  type FriendshipRecord,
  type GroupMember,
  type GroupSummary,
  type GuestRecord,
  type RecurringExpenseRecord,
  type ScopeType,
  type SplitMethod,
} from "@billmates/schemas";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRetryKey } from "../common/retryKey";
import { useAuth } from "../context/AuthContext";
import { useOffline } from "../offline/OfflineContext";
import { type PendingExpenseDraft } from "../offline/db";
import { localExpenseTime } from "../common/expenseTime";
import { DraftItem, SelectedReceiptFile, SheetPerson } from "../common/AddExpenseSheetShared";

export function useExpenseState({
  open,
  accountUid,
  accountName,
  claimedGuestIds,
  defaultCurrency,
  customCategories,
  groups,
  friends,
  guests,
  initialGroupId,
  initialScopeType,
  initialCounterpartyId,
  duplicateSource,
  editingExpense,
  editingDraft,
  editingSchedule,
  onClose,
  onSaved,
}: {
  open: boolean;
  accountUid: string;
  accountName: string;
  claimedGuestIds: readonly string[];
  defaultCurrency: CurrencyCode;
  customCategories: readonly string[];
  groups: readonly GroupSummary[];
  friends: readonly FriendshipRecord[];
  guests: readonly GuestRecord[];
  initialGroupId?: string | null;
  initialScopeType?: ScopeType | null;
  initialCounterpartyId?: string | null;
  duplicateSource?: ExpenseRecord | null;
  editingExpense?: ExpenseRecord | null;
  editingDraft?: PendingExpenseDraft | null;
  editingSchedule?: RecurringExpenseRecord | null;
  onClose: () => void;
  onSaved?: (expense?: ExpenseRecord, operationId?: string) => void;
}) {
  const {
    firebaseUser,
    createExpense,
    editExpense,
    createSchedule,
    updateSchedule,
    pauseSchedule,
    resumeSchedule,
    createAttachmentUpload,
    deleteAttachment,
  } = useAuth();
  const { isOnline, queueOfflineExpense, discardDraft } = useOffline();
  const previousPanel = useRef<string | null>(null);

  const [panel, setPanel] = useState<"Expense" | "SharedWith" | "Split" | "Payers" | "Details" | "Extras">("Expense");
  const bodyRef = useRef<HTMLDivElement>(null);
  const overlayRef = useSheetViewport(open);
  useEffect(() => {
    if (!open) previousPanel.current = null;
    if (open) {
      bodyRef.current?.scrollTo(0, 0);
      if (panel === "Expense" && previousPanel.current) {
        bodyRef.current
          ?.querySelector<HTMLButtonElement>('[data-panel="' + previousPanel.current + '"]')
          ?.focus();
        previousPanel.current = null;
      } else if (panel !== "Expense") {
        previousPanel.current = panel;
      }
      if (panel !== "Expense") bodyRef.current?.focus({ preventScroll: true });
    }
  }, [panel, open]);
  function showPanel(next: typeof panel) {
    setError(null);
    setPanel(next);
  }
  const [scopeType, setScopeType] = useState<ScopeType>("group");
  const [selectedGroupId, setSelectedGroupId] = useState<string>(initialGroupId ?? groups[0]?.groupId ?? "");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [expenseDate, setExpenseDate] = useState(() => localExpenseTime(new Date().toISOString()));
  const [category, setCategory] = useState<string>("General");
  const [customCategoryInput, setCustomCategoryInput] = useState("");
  const [tagsInput, setTagsInput] = useState("");

  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);

  const [splitMethod, setSplitMethod] = useState<SplitMethod>("equal");
  const [multiPayer, setMultiPayer] = useState(false);
  const [payerId, setPayerId] = useState<string>(accountUid);
  const [contributionsInput, setContributionsInput] = useState<Record<string, string>>({});

  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [standaloneFriendIds, setStandaloneFriendIds] = useState<string[]>([]);
  const [exactInput, setExactInput] = useState<Record<string, string>>({});
  const [percentInput, setPercentInput] = useState<Record<string, string>>({});
  const [weightInput, setWeightInput] = useState<Record<string, string>>({});

  const [categoryManual, setCategoryManual] = useState(false);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [discountInput, setDiscountInput] = useState("0");
  const [taxInput, setTaxInput] = useState("0");
  const [tipInput, setTipInput] = useState("0");

  // Phase 5: Recurrence & receipts
  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [repeatFrequency, setRepeatFrequency] = useState<RecurrenceFrequency>("monthly");
  const [repeatFirstDate, setRepeatFirstDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [repeatEndDate, setRepeatEndDate] = useState("");
  const [repeatTimeZone, setRepeatTimeZone] = useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  );
  const [schedulePaused, setSchedulePaused] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<SelectedReceiptFile[]>([]);
  const [existingAttachments, setExistingAttachments] = useState<ExpenseAttachmentRecord[]>([]);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const [retryKey, setRetryKey] = useState<string>(createRetryKey);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const standalonePool = useMemo<SheetPerson[]>(() => {
    const list: SheetPerson[] = [
      {
        personId: accountUid,
        uid: accountUid,
        displayName: accountName,
        status: "active",
      },
    ];
    for (const f of friends) {
      if (f.status !== "accepted") continue;
      const other = f.senderUid === accountUid ? f.recipientProfile : f.senderProfile;
      list.push({
        personId: other.uid,
        uid: other.uid,
        displayName: other.displayName,
        status: "active",
      });
    }
    for (const g of guests) {
      if (g.claimedByUid) continue;
      list.push({
        personId: g.guestId,
        uid: null,
        displayName: `${g.displayName} (Guest)`,
        status: "active",
      });
    }
    return list;
  }, [accountUid, accountName, friends, guests]);

  return {
    open,
    accountUid,
    accountName,
    claimedGuestIds,
    defaultCurrency,
    customCategories,
    groups,
    friends,
    initialGroupId,
    initialScopeType,
    initialCounterpartyId,
    duplicateSource,
    editingExpense,
    editingDraft,
    editingSchedule,
    onClose,
    onSaved,
    firebaseUser,
    createExpense,
    editExpense,
    createSchedule,
    updateSchedule,
    pauseSchedule,
    resumeSchedule,
    createAttachmentUpload,
    deleteAttachment,
    isOnline,
    queueOfflineExpense,
    discardDraft,
    previousPanel,
    panel,
    setPanel,
    overlayRef,
    bodyRef,
    showPanel,
    scopeType,
    setScopeType,
    selectedGroupId,
    setSelectedGroupId,
    description,
    setDescription,
    amount,
    setAmount,
    currency,
    setCurrency,
    expenseDate,
    setExpenseDate,
    category,
    setCategory,
    customCategoryInput,
    setCustomCategoryInput,
    tagsInput,
    setTagsInput,
    groupMembers,
    setGroupMembers,
    membersLoading,
    setMembersLoading,
    splitMethod,
    setSplitMethod,
    multiPayer,
    setMultiPayer,
    payerId,
    setPayerId,
    contributionsInput,
    setContributionsInput,
    participantIds,
    setParticipantIds,
    standaloneFriendIds,
    setStandaloneFriendIds,
    exactInput,
    setExactInput,
    percentInput,
    setPercentInput,
    weightInput,
    setWeightInput,
    categoryManual,
    setCategoryManual,
    items,
    setItems,
    discountInput,
    setDiscountInput,
    taxInput,
    setTaxInput,
    tipInput,
    setTipInput,
    repeatEnabled,
    setRepeatEnabled,
    repeatFrequency,
    setRepeatFrequency,
    repeatFirstDate,
    setRepeatFirstDate,
    repeatEndDate,
    setRepeatEndDate,
    repeatTimeZone,
    setRepeatTimeZone,
    schedulePaused,
    setSchedulePaused,
    selectedFiles,
    setSelectedFiles,
    existingAttachments,
    setExistingAttachments,
    deletingAttachmentId,
    setDeletingAttachmentId,
    attachmentError,
    setAttachmentError,
    retryKey,
    setRetryKey,
    submitting,
    setSubmitting,
    error,
    setError,
    standalonePool,
  };
}
