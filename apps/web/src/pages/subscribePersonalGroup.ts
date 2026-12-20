import {
  expenseSchema,
  recurringExpenseSchema,
  type ExpenseRecord,
  type RecurringExpenseRecord,
} from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { getServices } from "../firebase";
import { loadUserSnapshot } from "../offline/db";
import type { useGroupState } from "../pages/useGroupState";

export function subscribePersonalGroup(
  state: ReturnType<typeof useGroupState>,
  gid: string,
): (() => void) | undefined {
  const {
    account,
    recordSnapshot,
    setMembers,
    setMembersLoading,
    historyVersion,
    setPage,
    setOlder,
    setLoadError,
    setGroupBalances,
    setPairBalances,
    setGroupExpenses,
    setGroupSettlements,
    setGroupSchedules,
    setResumableImportJob,
    settingsOpen,
  } = state;

  setMembers([
    {
      personId: account.uid,
      kind: "user",
      uid: account.uid,
      displayName: account.displayName,
      username: account.username,
      status: "active",
      joinedAt: account.createdAt,
      leftAt: null,
      addedBy: account.uid,
    },
  ]);
  setMembersLoading(false);
  setGroupBalances([]);
  setPairBalances([]);
  setGroupSettlements([]);
  setResumableImportJob(null);

  const { db } = getServices();
  const personalSchedulesQuery = query(
    collection(db, "recurringExpenses"),
    where("authorizedUids", "array-contains", account.uid),
    orderBy("createdAt", "desc"),
    limit(25),
  );
  const unsubSchedules = onSnapshot(personalSchedulesQuery, (snapshot) => {
    if (snapshot.metadata.fromCache && snapshot.empty) return;
    const list: RecurringExpenseRecord[] = [];
    for (const docSnap of snapshot.docs) {
      const parsed = recurringExpenseSchema.safeParse(docSnap.data());
      if (parsed.success && parsed.data.scopeType === "personal" && parsed.data.status !== "ended") {
        list.push(parsed.data);
      }
    }
    setGroupSchedules(list);
  });

  if (settingsOpen) {
    return () => {
      unsubSchedules();
    };
  }

  let cancelled = false;
  const received = new Set<string>();
  void (async () => {
    const cExps = await loadUserSnapshot<ExpenseRecord[]>(account.uid, `group_expenses_${gid}`);
    if (cancelled) return;
    if (!received.has("GroupExpenses") && cExps?.data) setGroupExpenses(cExps.data);
  })();

  const personalExpensesQuery = query(
    collection(db, "expenses"),
    where("authorizedUids", "array-contains", account.uid),
    where("scopeType", "==", "personal"),
    orderBy("createdAt", "desc"),
    limit(25),
  );

  const unsubExpenses = onSnapshot(personalExpensesQuery, (snapshot) => {
    if (snapshot.metadata.fromCache && snapshot.empty) return;
    const list: ExpenseRecord[] = [];
    for (const docSnap of snapshot.docs) {
      const parsed = expenseSchema.safeParse(docSnap.data());
      if (parsed.success) list.push(parsed.data);
    }
    historyVersion.current++;
    setLoadError(false);
    setPage(snapshot);
    setOlder([]);
    received.add("GroupExpenses");
    setGroupExpenses(list);
    void recordSnapshot(`group_expenses_${gid}`, list);
  });

  return () => {
    cancelled = true;
    unsubExpenses();
    unsubSchedules();
  };
}
