import {
  expenseAttachmentSchema,
  groupMemberSchema,
  type ExpenseAttachmentRecord,
  type GroupMember,
} from "@billmates/schemas";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useMemo, useRef } from "react";
import { formatFirebaseError } from "../context/AuthContext";
import { getServices } from "../firebase";
import { loadUserSnapshot, saveUserSnapshot } from "../offline/db";
import { SheetPerson } from "../common/AddExpenseSheetShared";
import type { useUnfinishedExpense } from "./useUnfinishedExpense";
import { useBackDismiss } from "../common/useBackDismiss";
import { usePictures } from "../common/usePictures";
import { UserAvatar } from "../common/UserAvatar";

export function useExpensePeople(state: ReturnType<typeof useUnfinishedExpense>) {
  const {
    open,
    accountUid,
    accountName,
    claimedGuestIds,
    defaultCurrency,
    groups,
    editingExpense,
    editingDraft,
    editingSchedule,
    onClose,
    panel,
    showPanel,
    scopeType,
    selectedGroupId,
    setCurrency,
    groupMembers,
    setGroupMembers,
    setMembersLoading,
    setPayerId,
    setParticipantIds,
    setExistingAttachments,
    setDeletingAttachmentId,
    setAttachmentError,
    standalonePool,
    standaloneFriendIds,
  } = state;
  const currencyScope = useRef<string | null>(null);
  const initializedGroup = useRef<string | null>(null);
  useEffect(() => {
    if (
      !open ||
      !state.draftReady ||
      editingExpense ||
      editingDraft ||
      editingSchedule ||
      state.preserveAllocation
    ) {
      currencyScope.current = null;
      return;
    }
    const key = scopeType === "group" ? selectedGroupId : scopeType;
    if (currencyScope.current === key) return;
    currencyScope.current = key;
    if (scopeType === "group") {
      const group = groups.find((g) => g.groupId === selectedGroupId);
      setCurrency(group?.defaultCurrency ?? defaultCurrency);
    } else {
      setCurrency(defaultCurrency);
    }
  }, [
    open,
    editingExpense,
    editingDraft,
    editingSchedule,
    scopeType,
    selectedGroupId,
    groups,
    defaultCurrency,
    state.draftReady,
    state.preserveAllocation,
  ]);

  useEffect(() => {
    // Resolve local recovery before a cached or live membership snapshot can select everyone.
    if (!state.draftReady) return;
    if (!open || scopeType !== "group" || !selectedGroupId) {
      initializedGroup.current = null;
      setMembersLoading(false);
      setGroupMembers([]);
      return;
    }
    setMembersLoading(true);
    let cancelled = false;
    let resolvedFromFirestore = false;
    void loadUserSnapshot<GroupMember[]>(accountUid, `group_members_${selectedGroupId}`).then((cached) => {
      if (cancelled || resolvedFromFirestore || !cached?.data) return;
      setGroupMembers(cached.data);
      const active = cached.data.filter((m) => m.status === "active");
      if (
        !editingExpense &&
        !state.preserveAllocation &&
        !editingDraft &&
        !editingSchedule &&
        active.length &&
        initializedGroup.current !== selectedGroupId
      ) {
        initializedGroup.current = selectedGroupId;
        const self = active.find(
          (m) => m.personId === accountUid || m.uid === accountUid || claimedGuestIds.includes(m.personId),
        );
        setPayerId(self?.personId ?? active[0]?.personId ?? accountUid);
        setParticipantIds(active.map((m) => m.personId));
      }
      setMembersLoading(false);
    });

    const { db } = getServices();
    const membersQuery = query(
      collection(db, "groups", selectedGroupId, "members"),
      orderBy("joinedAt", "asc"),
    );
    const unsubscribe = onSnapshot(
      membersQuery,
      (snapshot) => {
        if (snapshot.metadata.fromCache && snapshot.empty) {
          return;
        }
        resolvedFromFirestore = true;
        const list: GroupMember[] = [];
        for (const docSnap of snapshot.docs) {
          const parsed = groupMemberSchema.safeParse(docSnap.data());
          if (parsed.success) list.push(parsed.data);
        }
        setGroupMembers(list);
        void saveUserSnapshot(accountUid, `group_members_${selectedGroupId}`, list);
        const active = list.filter((m) => m.status === "active");
        if (
          !editingExpense &&
          !state.preserveAllocation &&
          !editingDraft &&
          !editingSchedule &&
          active.length &&
          initializedGroup.current !== selectedGroupId
        ) {
          initializedGroup.current = selectedGroupId;
          const self = active.find(
            (m) => m.personId === accountUid || m.uid === accountUid || claimedGuestIds.includes(m.personId),
          );
          setPayerId(self?.personId ?? active[0]?.personId ?? accountUid);
          setParticipantIds(active.map((m) => m.personId));
        }
        setMembersLoading(false);
      },
      () => {
        setMembersLoading(false);
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [
    open,
    scopeType,
    selectedGroupId,
    state.draftReady,
    state.preserveAllocation,
    accountUid,
    claimedGuestIds,
    editingExpense,
    editingDraft,
    editingSchedule,
  ]);

  useEffect(() => {
    if (!open || !editingExpense) {
      setExistingAttachments([]);
      setAttachmentError(null);
      setDeletingAttachmentId(null);
      return;
    }
    setAttachmentError(null);
    const { db } = getServices();
    const attRef = collection(db, "expenses", editingExpense.expenseId, "attachments");
    const isActiveGroupMemberForEdit =
      editingExpense.scopeType === "group" &&
      editingExpense.groupId !== null &&
      groupMembers.some((member) => member.uid === accountUid && member.status === "active");
    const attQuery = isActiveGroupMemberForEdit
      ? query(attRef, orderBy("createdAt", "asc"))
      : query(attRef, where("authorizedUids", "array-contains", accountUid), orderBy("createdAt", "asc"));

    const unsubscribe = onSnapshot(
      attQuery,
      (snap) => {
        const loaded: ExpenseAttachmentRecord[] = [];
        for (const docSnap of snap.docs) {
          const parsed = expenseAttachmentSchema.safeParse(docSnap.data());
          if (parsed.success) loaded.push(parsed.data);
        }
        setExistingAttachments(loaded);
      },
      (err) => {
        setAttachmentError(formatFirebaseError(err));
      },
    );
    return () => unsubscribe();
  }, [open, editingExpense, accountUid, groupMembers]);

  useBackDismiss(open, onClose);
  useBackDismiss(open && panel !== "Expense", () => showPanel("Expense"));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        if (panel === "Expense") onClose();
        else showPanel("Expense");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, panel, showPanel]);

  const available = useMemo<SheetPerson[]>(() => {
    if (scopeType === "personal") {
      return [
        {
          personId: accountUid,
          uid: accountUid,
          displayName: accountName,
          status: "active",
        },
      ];
    }
    if (scopeType === "standalone") {
      const allowedIds = new Set([accountUid, ...standaloneFriendIds]);
      return standalonePool.filter((person) => allowedIds.has(person.personId));
    }
    return groupMembers
      .filter((m) => m.status === "active")
      .map((m) => ({
        personId: m.personId,
        uid: m.uid,
        displayName: m.displayName,
        status: m.status,
      }));
  }, [scopeType, accountUid, accountName, standalonePool, standaloneFriendIds, groupMembers]);

  // The ledger breaks rounding ties in input order. Preserve it across edits.
  const peoplePool = useMemo(() => {
    const payload = editingDraft?.payload;
    const order =
      (editingExpense ?? state.duplicateSource)?.participantIds ??
      editingSchedule?.participantIds ??
      payload?.participantIds ??
      (payload?.weightedShares ?? payload?.percentageShares ?? payload?.exactShares)?.map(
        (row) => row.personId,
      );
    if (!order) return available;
    const positions = new Map(order.map((id, index) => [id, index]));
    const rank = (person: SheetPerson) => positions.get(person.personId) ?? order.length;
    return [...available].sort((a, b) => rank(a) - rank(b));
  }, [available, editingExpense, editingSchedule, editingDraft]);

  const pictures = usePictures(
    open && panel === "Expense" && (!editingExpense && !editingSchedule || scopeType === "standalone")
      ? standalonePool.map((person) => person.uid)
      : open && (panel === "Split" || panel === "Payers")
        ? peoplePool.map((person) => person.uid)
        : [],
  );
  function personPicture(person: SheetPerson) {
    return (
      <UserAvatar
        size="xs"
        displayName={person.displayName}
        avatarUrl={person.uid ? pictures.get(person.uid) : null}
      />
    );
  }

  return { ...state, peoplePool, personPicture };
}
