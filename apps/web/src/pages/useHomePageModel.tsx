import { formatMinorUnits } from "@billmates/core";
import {
  balanceRecordSchema,
  expenseSchema,
  type BalanceRecord,
  type ExpenseRecord,
} from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { formatMultiCurrencySum, formatSignedMultiCurrency } from "../common/multiCurrency";
import { isPersonalGroupId, withPersonalGroup } from "../common/personalGroup";
import { useExchangeRates } from "../common/useExchangeRates";
import { useAppShell } from "../components/AppShell";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";

export function useHomePageModel() {
  const { account, groups, groupsLoading, openAddExpense, preview } = useAppShell();
  const { isOnline, pendingDrafts, syncing, recordSnapshot, syncNow, retryNeedsReviewDraft, discardDraft } =
    useOffline();
  const [balances, setBalances] = useState<BalanceRecord[]>(preview?.balances ?? []);
  const [recentExpenses, setRecentExpenses] = useState<ExpenseRecord[]>(preview?.expenses ?? []);
  const [inspectedExpense, setInspectedExpense] = useState<ExpenseRecord | null>(null);

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    // A delayed IndexedDB read must never replace a newer Firestore snapshot.
    const received = new Set<string>();
    void (async () => {
      const [cachedBals, cachedExps] = await Promise.all([
        loadUserSnapshot<BalanceRecord[]>(account.uid, "home_balances"),
        loadUserSnapshot<ExpenseRecord[]>(account.uid, "home_recent_expenses"),
      ]);
      if (cancelled) return;
      if (!received.has("Balances") && cachedBals?.data) setBalances(cachedBals.data);
      if (!received.has("RecentExpenses") && cachedExps?.data) setRecentExpenses(cachedExps.data);
    })();

    const { db } = getServices();
    const balancesQuery = query(
      collection(db, "balances"),
      where("authorizedUids", "array-contains", account.uid),
    );
    const expensesQuery = query(
      collection(db, "expenses"),
      where("authorizedUids", "array-contains", account.uid),
      orderBy("createdAt", "desc"),
      limit(30),
    );

    const unsubBalances = onSnapshot(balancesQuery, (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const loaded: BalanceRecord[] = [];
      for (const docSnap of snap.docs) {
        const parsed = balanceRecordSchema.safeParse(docSnap.data());
        if (
          parsed.success &&
          (parsed.data.personId === account.uid ||
            parsed.data.uid === account.uid ||
            account.claimedGuestIds.includes(parsed.data.personId))
        ) {
          loaded.push(parsed.data);
        }
      }
      received.add("Balances");
      setBalances(loaded);
      void recordSnapshot("home_balances", loaded);
    });

    const unsubExpenses = onSnapshot(expensesQuery, (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const loaded: ExpenseRecord[] = [];
      for (const docSnap of snap.docs) {
        const parsed = expenseSchema.safeParse(docSnap.data());
        if (parsed.success) loaded.push(parsed.data);
      }
      received.add("RecentExpenses");
      setRecentExpenses(loaded);
      void recordSnapshot("home_recent_expenses", loaded);
    });

    return () => {
      cancelled = true;
      unsubBalances();
      unsubExpenses();
    };
  }, [account.uid, account.claimedGuestIds, recordSnapshot, preview]);

  const totalsByCurrency = new Map<string, { net: number; owe: number; owed: number }>();
  for (const b of balances) {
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

  const defaultSummary = totalsByCurrency.get(account.defaultCurrency) ?? {
    net: 0,
    owe: 0,
    owed: 0,
  };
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
  const overallHeadline = (() => {
    if (!overallNetFormatted) {
      return formatMinorUnits(0, account.defaultCurrency);
    }
    if (hasExtraCurrencies && overallNetFormatted.approxNetMinor !== null) {
      const approx = overallNetFormatted.approxNetMinor;
      return `≈ ${approx < 0 ? "-" : ""}${formatMinorUnits(Math.abs(approx), account.defaultCurrency)}`;
    }
    return overallNetFormatted.text.replace(/^\+ /, "").replace(/^- /, "-");
  })();
  const activeRecentExpenses = recentExpenses.filter((expense) => expense.status !== "deleted").slice(0, 10);

  function formatGroupBalanceLabel(groupId: string): string {
    if (isPersonalGroupId(groupId)) return "Private";
    const groupBalances = balances.filter((b) => b.groupId === groupId && b.netMinor !== 0);
    if (groupBalances.length === 0) return "Settled";
    const formatted = formatSignedMultiCurrency({
      entries: groupBalances.map((b) => ({
        currency: b.currency,
        amountMinor: b.netMinor,
      })),
      displayCurrency: account.defaultCurrency,
      snapshot: rateInfo,
      positivePrefix: "You are owed",
      negativePrefix: "You owe",
    });
    return formatted?.text ?? "Settled";
  }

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
    defaultSummary,
    hasExtraCurrencies,
    overallNetFormatted,
    overallOweSum,
    overallOwedSum,
    overallHeadline,
    activeRecentExpenses,
    formatGroupBalanceLabel,
    inspectedGroup,
  };
}
export type HomePageModel = NonNullable<ReturnType<typeof useHomePageModel>>;
