import {
  balanceRecordSchema,
  groupMemberSchema,
  importJobSummarySchema,
  pairBalanceRecordSchema,
  recurringExpenseSchema,
  type BalanceRecord,
  type GroupMember,
  type ImportJobSummary,
  type PairBalanceRecord,
  type RecurringExpenseRecord,
} from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect } from "react";
import { getServices } from "../firebase";
import { loadUserSnapshot } from "../offline/db";
import { subscribePersonalGroup } from "./subscribePersonalGroup";
import type { useGroupState } from "./useGroupState";

export function useGroupSubscriptions(state: ReturnType<typeof useGroupState>) {
  const {
    account,
    isPersonalGroup,
    isActiveMember,
    recordSnapshot,
    setMembers,
    setMembersLoading,
    setGroupBalances,
    setPairBalances,
    setGroupSchedules,
    setResumableImportJob,
    settingsOpen,
    setManageError,
    gid,
  } = state;
  useEffect(() => {
    if (!gid) {
      setMembers([]);
      setGroupBalances([]);
      setPairBalances([]);
      setMembersLoading(false);
      return;
    }
    setManageError(null);
    if (isPersonalGroup) {
      return subscribePersonalGroup(state);
    }

    setMembersLoading(true);
    let cancelled = false;
    // A delayed IndexedDB read must never replace a newer Firestore snapshot.
    const received = new Set<string>();
    void (async () => {
      const [cMembers, cBals, cPairs] = await Promise.all([
        loadUserSnapshot<GroupMember[]>(account.uid, `group_members_${gid}`),
        loadUserSnapshot<BalanceRecord[]>(account.uid, `group_balances_${gid}`),
        loadUserSnapshot<PairBalanceRecord[]>(account.uid, `group_pairs_${gid}`),
      ]);
      if (cancelled) return;
      if (!received.has("Members") && cMembers?.data) {
        setMembers(cMembers.data);
        setMembersLoading(false);
      }
      if (!received.has("GroupBalances") && cBals?.data) setGroupBalances(cBals.data);
      if (!received.has("PairBalances") && cPairs?.data) setPairBalances(cPairs.data);
    })();
    const { db } = getServices();

    const membersQuery = query(collection(db, "groups", gid, "members"), orderBy("joinedAt", "asc"));

    const balancesQuery = isActiveMember
      ? query(collection(db, "balances"), where("groupId", "==", gid))
      : query(
          collection(db, "balances"),
          where("authorizedUids", "array-contains", account.uid),
          where("groupId", "==", gid),
        );

    const pairBalancesQuery = isActiveMember
      ? query(collection(db, "pairBalances"), where("groupId", "==", gid))
      : query(
          collection(db, "pairBalances"),
          where("authorizedUids", "array-contains", account.uid),
          where("groupId", "==", gid),
        );

    const schedulesQuery = isActiveMember
      ? query(
          collection(db, "recurringExpenses"),
          where("groupId", "==", gid),
          orderBy("createdAt", "desc"),
          limit(25),
        )
      : query(
          collection(db, "recurringExpenses"),
          where("authorizedUids", "array-contains", account.uid),
          where("groupId", "==", gid),
          orderBy("createdAt", "desc"),
          limit(25),
        );

    const unsubMembers = onSnapshot(
      membersQuery,
      (snapshot) => {
        if (snapshot.metadata.fromCache && snapshot.empty) return;
        const list: GroupMember[] = [];
        for (const docSnap of snapshot.docs) {
          const parsed = groupMemberSchema.safeParse(docSnap.data());
          if (parsed.success) list.push(parsed.data);
        }
        received.add("Members");
        setMembers(list);
        setMembersLoading(false);
        void recordSnapshot(`group_members_${gid}`, list);
      },
      () => setMembersLoading(false),
    );

    const unsubSchedules = onSnapshot(schedulesQuery, (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const list: RecurringExpenseRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const parsed = recurringExpenseSchema.safeParse(docSnap.data());
        if (parsed.success && parsed.data.status !== "ended") list.push(parsed.data);
      }
      setGroupSchedules(list);
    });

    if (settingsOpen)
      return () => {
        cancelled = true;
        unsubMembers();
        unsubSchedules();
      };
    const unsubBalances = onSnapshot(balancesQuery, (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const list: BalanceRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const parsed = balanceRecordSchema.safeParse(docSnap.data());
        if (parsed.success) list.push(parsed.data);
      }
      received.add("GroupBalances");
      setGroupBalances(list);
      void recordSnapshot(`group_balances_${gid}`, list);
    });

    const unsubPairBalances = onSnapshot(pairBalancesQuery, (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const list: PairBalanceRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const parsed = pairBalanceRecordSchema.safeParse(docSnap.data());
        if (parsed.success) list.push(parsed.data);
      }
      received.add("PairBalances");
      setPairBalances(list);
      void recordSnapshot(`group_pairs_${gid}`, list);
    });

    const importJobsQuery = query(
      collection(db, "importActivity"),
      where("ownerUid", "==", account.uid),
      where("groupId", "==", gid),
      orderBy("createdAt", "desc"),
      limit(3),
    );
    const unsubImportJobs = onSnapshot(
      importJobsQuery,
      (snapshot) => {
        const pending = snapshot.docs
          .map((d) => importJobSummarySchema.safeParse(d.data()))
          .filter((res) => res.success && res.data.status !== "completed")
          .map((res) => (res as { success: true; data: ImportJobSummary }).data);
        setResumableImportJob(pending[0] ?? null);
      },
      () => setResumableImportJob(null),
    );

    return () => {
      cancelled = true;
      unsubMembers();
      unsubBalances();
      unsubPairBalances();
      unsubSchedules();
      unsubImportJobs();
    };
  }, [gid, account.uid, account.displayName, account.username, account.createdAt, isPersonalGroup, isActiveMember, recordSnapshot, settingsOpen]);

  return state;
}
