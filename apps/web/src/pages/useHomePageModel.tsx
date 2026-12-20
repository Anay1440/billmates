import { expenseSchema, type ExpenseRecord } from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where, type QuerySnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { formatMultiCurrencySum, formatSignedMultiCurrency } from "../common/multiCurrency";
import { withPersonalGroup } from "../common/personalGroup";
import { useViewerBalances } from "../common/useViewerBalances";
import { recentActiveExpenses } from "../common/ledgerEntries";
import { useExchangeRates } from "../common/useExchangeRates";
import { useAppShell } from "../components/AppShell";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";

export function useHomePageModel() {
  const { account, groups, groupsLoading, openAddExpense, preview } = useAppShell();
  const { isOnline, pendingDrafts, syncing, recordSnapshot, syncNow, retryNeedsReviewDraft, discardDraft } =
    useOffline();
  const balances = useViewerBalances();
  const [recentExpenses, setRecentExpenses] = useState<ExpenseRecord[]>(preview?.expenses ?? []);
  const [inspectedExpense, setInspectedExpense] = useState<ExpenseRecord | null>(null);

  useEffect(() => {
    if (preview) return;
    let ignoreCache = false;
    void loadUserSnapshot<ExpenseRecord[]>(account.uid, "home_recent_expenses").then((cached) => {
      if (!ignoreCache && cached) setRecentExpenses(cached.data);
    });

    const authorized = query(
      collection(getServices().db, "expenses"),
      where("authorizedUids", "array-contains", account.uid),
    );
    const expensesQuery = query(
      authorized,
      where("status", "==", "active"),
      orderBy("expenseDate", "desc"),
      orderBy("createdAt", "desc"),
      limit(30),
    );
    function receive(snapshot: QuerySnapshot) {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const loaded: ExpenseRecord[] = [];
      for (const doc of snapshot.docs) {
        const parsed = expenseSchema.safeParse(doc.data());
        if (parsed.success) loaded.push(parsed.data);
      }
      ignoreCache = true;
      setRecentExpenses(loaded);
      void recordSnapshot("home_recent_expenses", loaded);
    }
    let unsubscribe = onSnapshot(expensesQuery, receive, (error) => {
      // Keep Home usable while the expenseDate index builds during rollout.
      if (error.code === "failed-precondition") {
        unsubscribe = onSnapshot(query(authorized, orderBy("createdAt", "desc"), limit(30)), receive);
      }
    });

    return () => {
      ignoreCache = true;
      unsubscribe();
    };
  }, [account.uid, recordSnapshot, preview]);

  const totalsByCurrency = new Map<string, { net: number; owe: number; owed: number }>();
  for (const b of balances ?? []) {
    const current = totalsByCurrency.get(b.currency) ?? {
      net: 0,
      owe: 0,
      owed: 0,
    };
    current.net += b.netMinor;
    if (b.netMinor < 0) current.owe += -b.netMinor;
    if (b.netMinor > 0) current.owed += b.netMinor;
    totalsByCurrency.set(b.currency, current);
  }

  const extraCurrencies = Array.from(totalsByCurrency.entries()).filter(
    ([code, totals]) => code !== account.defaultCurrency && totals.net !== 0,
  );
  const hasExtraCurrencies = extraCurrencies.length > 0;
  const { rateInfo } = useExchangeRates(account.uid, account.defaultCurrency, !preview && hasExtraCurrencies);

  const overallNetFormatted = formatSignedMultiCurrency({
    entries: Array.from(totalsByCurrency.entries()).map(([currency, totals]) => ({
      currency: currency as typeof account.defaultCurrency,
      amountMinor: totals.net,
    })),
    displayCurrency: account.defaultCurrency,
    snapshot: rateInfo,
    positivePrefix: "+",
    negativePrefix: "-",
  });
  const overallOweSum = formatMultiCurrencySum({
    amounts: Array.from(totalsByCurrency.entries())
      .filter(([, totals]) => totals.owe > 0)
      .map(([currency, totals]) => ({
        currency: currency as typeof account.defaultCurrency,
        amountMinor: totals.owe,
      })),
    displayCurrency: account.defaultCurrency,
  });
  const overallOwedSum = formatMultiCurrencySum({
    amounts: Array.from(totalsByCurrency.entries())
      .filter(([, totals]) => totals.owed > 0)
      .map(([currency, totals]) => ({
        currency: currency as typeof account.defaultCurrency,
        amountMinor: totals.owed,
      })),
    displayCurrency: account.defaultCurrency,
  });
  const activeRecentExpenses = recentActiveExpenses(recentExpenses);

  const inspectedGroup = inspectedExpense?.groupId
    ? groups.find((g) => g.groupId === inspectedExpense.groupId)
    : null;

  const displayGroups = withPersonalGroup(account, groups);

  return {
    account,
    groups,
    displayGroups,
    groupsLoading,
    openAddExpense,
    isOnline,
    pendingDrafts,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    balances,
    inspectedExpense,
    setInspectedExpense,
    rateInfo,
    hasExtraCurrencies,
    overallNetFormatted,
    overallOweSum,
    overallOwedSum,
    activeRecentExpenses,
    inspectedGroup,
  };
}
export type HomePageModel = NonNullable<ReturnType<typeof useHomePageModel>>;
