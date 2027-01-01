import {
  friendshipRecordSchema,
  groupSummarySchema,
  guestRecordSchema,
  type ExpenseRecord,
  type FriendshipRecord,
  type GroupSummary,
  type GuestRecord,
  type RecurringExpenseRecord,
  type ScopeType,
} from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { notificationDestination } from "../common/notificationDestination";
import { hydratePictureCache } from "../common/usePictures";
import { useAuth } from "../context/AuthContext";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot, type PendingExpenseDraft } from "../offline/db";
import type { AddExpenseLaunchOptions } from "./AppShell";

export function useShellSession(initialGroups?: GroupSummary[]) {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const { view } = notificationDestination(location.pathname, location.search);
  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [view]);
  const { authLoading, accountLoading, firebaseUser, emailVerified, account, redirectHomeOnSignOut } =
    useAuth();
  const [groups, setGroups] = useState<GroupSummary[]>(initialGroups ?? []);
  const [groupsLoading, setGroupsLoading] = useState(!initialGroups);
  const [friends, setFriends] = useState<FriendshipRecord[]>([]);
  const [guests, setGuests] = useState<GuestRecord[]>([]);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetGroupId, setSheetGroupId] = useState<string | null>(null);
  const [sheetScopeType, setSheetScopeType] = useState<ScopeType | null>(null);
  const [sheetCounterpartyId, setSheetCounterpartyId] = useState<string | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<ExpenseRecord | null>(null);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [editingDraft, setEditingDraft] = useState<PendingExpenseDraft | null>(null);
  const [editingSchedule, setEditingSchedule] = useState<RecurringExpenseRecord | null>(null);
  const { startup, isOnline, lastSyncAt, pendingDrafts, syncing, storageWarning, recordSnapshot, syncNow } =
    useOffline();

  const triggerRef = useRef<HTMLElement | null>(null);
  const onExpenseSavedRef = useRef<AddExpenseLaunchOptions["onExpenseSaved"]>(undefined);
  const onCancelRef = useRef<(() => void) | null>(null);

  const accountUid = account?.uid;
  const previewUid = startup?.account.uid;
  useEffect(() => {
    // SessionShell is keyed by UID, so the preview survives confirmation only for that user.
    const uid = accountUid ?? previewUid;
    if (!uid) return;
    let cancelled = false;
    void hydratePictureCache(uid);
    // A delayed IndexedDB read must never replace a newer Firestore snapshot.
    const received = new Set<string>();
    void (async () => {
      const [cachedGroups, cachedFriends, cachedGuests] = await Promise.all([
        loadUserSnapshot<GroupSummary[]>(uid, "groups"),
        loadUserSnapshot<FriendshipRecord[]>(uid, "friends"),
        loadUserSnapshot<GuestRecord[]>(uid, "guests"),
      ]);
      if (cancelled) return;
      if (!received.has("Groups") && cachedGroups?.data) {
        setGroups(cachedGroups.data);
        setGroupsLoading(false);
      }
      if (!received.has("Friends") && cachedFriends?.data) setFriends(cachedFriends.data);
      if (!received.has("Guests") && cachedGuests?.data) setGuests(cachedGuests.data);
    })();

    if (!accountUid)
      return () => {
        cancelled = true;
      };
    const { db } = getServices();

    const groupsQuery = query(
      collection(db, "groups"),
      where("memberUids", "array-contains", accountUid),
      orderBy("updatedAt", "desc"),
      limit(50),
    );
    const friendsQuery = query(
      collection(db, "friendships"),
      where("pairUids", "array-contains", accountUid),
      orderBy("updatedAt", "desc"),
      limit(100),
    );
    const guestsQuery = query(
      collection(db, "guests"),
      where("createdBy", "==", accountUid),
      orderBy("createdAt", "desc"),
      limit(100),
    );

    const unsubGroups = onSnapshot(
      groupsQuery,
      (snapshot) => {
        if (snapshot.metadata.fromCache && snapshot.empty) {
          return;
        }
        const loaded: GroupSummary[] = [];
        for (const docSnap of snapshot.docs) {
          const parsed = groupSummarySchema.safeParse({
            ...docSnap.data(),
            groupId: docSnap.id,
          });
          if (parsed.success) loaded.push(parsed.data);
        }
        received.add("Groups");
        setGroups(loaded);
        setGroupsLoading(false);
        void recordSnapshot("groups", loaded);
      },
      () => setGroupsLoading(false),
    );

    const unsubFriends = onSnapshot(friendsQuery, (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const loaded: FriendshipRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const parsed = friendshipRecordSchema.safeParse(docSnap.data());
        if (parsed.success) loaded.push(parsed.data);
      }
      received.add("Friends");
      setFriends(loaded);
      void recordSnapshot("friends", loaded);
    });

    const unsubGuests = onSnapshot(guestsQuery, (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const loaded: GuestRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const parsed = guestRecordSchema.safeParse(docSnap.data());
        if (parsed.success) loaded.push(parsed.data);
      }
      received.add("Guests");
      setGuests(loaded);
      void recordSnapshot("guests", loaded);
    });

    return () => {
      cancelled = true;
      unsubGroups();
      unsubFriends();
      unsubGuests();
    };
  }, [accountUid, previewUid, recordSnapshot]);

  const openAddExpense = useCallback(
    (groupIdOrOptions: string | null | AddExpenseLaunchOptions = null, trigger?: HTMLElement | null) => {
      const opts: AddExpenseLaunchOptions =
        typeof groupIdOrOptions === "object" && groupIdOrOptions !== null
          ? groupIdOrOptions
          : { groupId: groupIdOrOptions, trigger };

      triggerRef.current =
        opts.trigger ??
        trigger ??
        (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      onExpenseSavedRef.current = opts.onExpenseSaved;
      onCancelRef.current = opts.onCancel ?? null;
      setSheetGroupId(opts.groupId ?? null);
      setSheetScopeType(opts.scopeType ?? null);
      setSheetCounterpartyId(opts.counterpartyId ?? null);
      setDuplicateSource(opts.duplicateSource ?? null);
      setEditingExpense(opts.editingExpense ?? null);
      setEditingDraft(opts.editingDraft ?? null);
      setEditingSchedule(opts.editingSchedule ?? null);
      setSheetOpen(true);
    },
    [],
  );

  const closeAddExpense = useCallback(() => {
    onExpenseSavedRef.current = undefined;
    const onCancel = onCancelRef.current;
    onCancelRef.current = null;
    setSheetOpen(false);
    setDuplicateSource(null);
    setEditingExpense(null);
    setEditingDraft(null);
    setEditingSchedule(null);
    if (onCancel) {
      triggerRef.current = null;
      onCancel();
    }
  }, []);

  // Restore focus after React has removed the sheet and its focused input.
  useLayoutEffect(() => {
    if (sheetOpen) return;
    const target = triggerRef.current;
    triggerRef.current = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
  }, [sheetOpen]);

  return {
    location,
    mainRef,
    view,
    authLoading,
    accountLoading,
    firebaseUser,
    emailVerified,
    account,
    redirectHomeOnSignOut,
    groups,
    groupsLoading,
    friends,
    guests,
    sheetOpen,
    sheetGroupId,
    sheetScopeType,
    sheetCounterpartyId,
    duplicateSource,
    editingExpense,
    editingDraft,
    editingSchedule,
    isOnline,
    lastSyncAt,
    pendingDrafts,
    syncing,
    storageWarning,
    syncNow,
    onCancelRef,
    onExpenseSavedRef,
    openAddExpense,
    closeAddExpense,
  };
}
