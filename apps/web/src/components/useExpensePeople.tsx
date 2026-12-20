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
import type { useExpenseReset } from "./useExpenseReset";
import { useBackDismiss } from "../common/useBackDismiss";
import { usePictures } from "../common/usePictures";
import { UserAvatar } from "../common/UserAvatar";

export function useExpensePeople(state: ReturnType<typeof useExpenseReset>) {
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
    if (!open || editingExpense || editingDraft || editingSchedule) {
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
  ]);

  useEffect(() => {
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
  useBackDismiss(open && panel === "SplitMethod", () => showPanel("Split"));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        if (panel === "Expense") onClose();
        else showPanel(panel === "SplitMethod" ? "Split" : "Expense");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, panel, showPanel]);

  const peoplePool = useMemo<SheetPerson[]>(() => {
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

  const pictures = usePictures(
    open && panel === "Expense" && scopeType === "standalone"
      ? standalonePool.map((person) => person.uid)
      : open && (panel === "Split" || panel === "SplitMethod")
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
