import {
  expenseSchema,
  importJobSummarySchema,
  recurringExpenseSchema,
  settlementSchema,
  type ExpenseRecord,
  type ImportJobSummary,
  type RecurringExpenseRecord,
  type SettlementRecord,
} from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { useAppShell } from "../components/AppShell";
import { callBackend, formatFirebaseError, useAuth } from "../context/AuthContext";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";
import { settlementNames } from "../common/ledgerNames";
import { useNotificationDeepLink } from "../common/useNotificationDeepLink";

export function useActivityPageModel() {
  const { account, groups, openAddExpense } = useAppShell();
  const { isOnline, pendingDrafts, syncing, recordSnapshot, syncNow, retryNeedsReviewDraft, discardDraft } =
    useOffline();
  const { undoImportJob } = useAuth();
  const [legacy, setLegacy] = useState<ImportJobSummary[]>([]);
  const [imports, setImports] = useState<ImportJobSummary[]>([]);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [undoError, setUndoError] = useState("");
  const [pendingUndo, setPendingUndo] = useState<{
    job: ImportJobSummary;
    groupName: string;
  } | null>(null);
  async function undo(job: ImportJobSummary) {
    setUndoing(job.importId);
    setUndoError("");
    try {
      for (;;) {
        const result = await undoImportJob({
          importId: job.importId,
          maxRows: 25,
        });
        if (result.done) break;
      }
      setPendingUndo(null);
    } catch (error) {
      setUndoError(formatFirebaseError(error));
    } finally {
      setUndoing(null);
    }
  }
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [schedules, setSchedules] = useState<RecurringExpenseRecord[]>([]);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [loading, setLoading] = useState(true);
  const [inspectedExpense, setInspectedExpense] = useState<ExpenseRecord | null>(null);
  const [inspectedSettlement, setInspectedSettlement] = useState<SettlementRecord | null>(null);

  useNotificationDeepLink({
    expenses,
    settlements,
    onOpenExpense: setInspectedExpense,
    onOpenSettlement: setInspectedSettlement,
  });

  useEffect(() => {
    setLoading(true);
    let cancelled = false;
    // A delayed IndexedDB read must never replace a newer Firestore snapshot.
    const received = new Set<string>();
    void (async () => {
      const [cachedExp, cachedSet] = await Promise.all([
        loadUserSnapshot<ExpenseRecord[]>(account.uid, "activity_expenses"),
        loadUserSnapshot<SettlementRecord[]>(account.uid, "activity_settlements"),
      ]);
      if (cancelled) return;
      if (!received.has("Expenses") && cachedExp?.data) {
        setExpenses(cachedExp.data);
        setLoading(false);
      }
      if (!received.has("Settlements") && cachedSet?.data) setSettlements(cachedSet.data);
    })();

    const { db } = getServices();
    const expQ = query(
      collection(db, "expenses"),
      where("authorizedUids", "array-contains", account.uid),
      orderBy("createdAt", "desc"),
      where("sourceChannel", "in", ["web", "mcp"]),
      limit(30),
    );
    const setQ = query(
      collection(db, "settlements"),
      where("authorizedUids", "array-contains", account.uid),
      orderBy("createdAt", "desc"),
      where("sourceChannel", "in", ["web", "mcp"]),
      limit(30),
    );
    const unsubImports = onSnapshot(
      query(
        collection(db, "importActivity"),
        where("authorizedUids", "array-contains", account.uid),
        orderBy("createdAt", "desc"),
        limit(30),
      ),
      (snap) => {
        setImports(snap.docs.map((d) => importJobSummarySchema.parse(d.data())));
      },
      () => setUndoError("Could not load import activity."),
    );
    const schedQ = query(
      collection(db, "recurringExpenses"),
      where("authorizedUids", "array-contains", account.uid),
      orderBy("createdAt", "desc"),
      limit(25),
    );

    const unsubExp = onSnapshot(
      expQ,
      (snap) => {
        if (snap.metadata.fromCache && snap.empty) return;
        const list: ExpenseRecord[] = [];
        for (const docSnap of snap.docs) {
          const parsed = expenseSchema.safeParse(docSnap.data());
          if (parsed.success) list.push(parsed.data);
        }
        received.add("Expenses");
        setExpenses(list);
        setLoading(false);
        void recordSnapshot("activity_expenses", list);
      },
      () => setLoading(false),
    );

    const unsubSet = onSnapshot(setQ, (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const list: SettlementRecord[] = [];
      for (const docSnap of snap.docs) {
        const parsed = settlementSchema.safeParse(docSnap.data());
        if (parsed.success) list.push(parsed.data);
      }
      received.add("Settlements");
      setSettlements(list);
      void recordSnapshot("activity_settlements", list);
    });

    const unsubSched = onSnapshot(schedQ, (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const list: RecurringExpenseRecord[] = [];
      for (const docSnap of snap.docs) {
        const parsed = recurringExpenseSchema.safeParse(docSnap.data());
        if (parsed.success) list.push(parsed.data);
      }
      setSchedules(list);
    });

    return () => {
      cancelled = true;
      unsubImports();
      unsubExp();
      unsubSet();
      unsubSched();
    };
  }, [account.uid, recordSnapshot]);

  const legacyIds = JSON.stringify(
    [
      ...new Set(
        [...expenses, ...settlements].flatMap((item) =>
          item.sourceChannel === "web" && item.importSource ? [item.importSource.importId] : [],
        ),
      ),
    ].sort(),
  );
  useEffect(() => {
    if (legacyIds === "[]" || !isOnline) return;
    let cancelled = false;
    void callBackend<string[], unknown>("getLegacyImportActivity", JSON.parse(legacyIds))
      .then((data) => {
        if (!cancelled) setLegacy(importJobSummarySchema.array().parse(data));
      })
      .catch(() => {
        if (!cancelled) setUndoError("Could not load earlier imports.");
      });
    return () => {
      cancelled = true;
    };
  }, [legacyIds, isOnline, account.uid]);
  const jobs = [...imports, ...legacy.filter((j) => !imports.some((i) => i.importId === j.importId))];
  const shortName = settlementNames(settlements);
  const filteredExpenses = expenses.filter((e) => {
    if (e.importSource) return false;
    if (filter === "settlements") return false;
    if (filter === "personal") return e.scopeType === "personal";
    return true;
  });
  const filteredSettlements =
    filter === "all" || filter === "settlements" ? settlements.filter((s) => !s.importSource) : [];

  const timeline = [
    ...jobs
      .filter((j) => filter === "all" && j.importedCount + j.replayedCount > 0)
      .map((item) => ({
        kind: "import" as const,
        id: item.importId,
        createdAt: item.createdAt,
        item,
      })),
    ...filteredExpenses.map((e) => ({
      kind: "expense" as const,
      id: e.expenseId,
      createdAt: e.createdAt,
      item: e,
    })),
    ...filteredSettlements.map((s) => ({
      kind: "settlement" as const,
      id: s.settlementId,
      createdAt: s.createdAt,
      item: s,
    })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const inspectedGroup = inspectedExpense?.groupId
    ? groups.find((g) => g.groupId === inspectedExpense.groupId)
    : null;

  return {
    account,
    groups,
    openAddExpense,
    isOnline,
    pendingDrafts,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    undoing,
    undoError,
    setUndoError,
    pendingUndo,
    setPendingUndo,
    undo,
    expenses,
    settlements,
    schedules,
    filter,
    setFilter,
    loading,
    inspectedExpense,
    setInspectedExpense,
    inspectedSettlement,
    setInspectedSettlement,
    shortName,
    timeline,
    inspectedGroup,
  };
}
export type ActivityPageModel = NonNullable<ReturnType<typeof useActivityPageModel>>;
type ActivityFilter = "all" | "expenses" | "settlements" | "personal";
