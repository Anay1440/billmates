import { formatMultiCurrencySum, formatSignedMultiCurrency } from "../common/multiCurrency";
import { useViewerBalances } from "../common/useViewerBalances";
import { useExchangeRates } from "../common/useExchangeRates";
import { useAppShell } from "../components/AppShell";
import { useOffline } from "../offline/OfflineContext";

export function useHomePageModel() {
  const { account, openAddExpense, preview } = useAppShell();
  const { isOnline, pendingDrafts, syncing, syncNow, retryNeedsReviewDraft, discardDraft } =
    useOffline();
  const balances = useViewerBalances();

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

  return {
    account,
    openAddExpense,
    isOnline,
    pendingDrafts,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    balances,
    overallNetFormatted,
    overallOweSum,
    overallOwedSum,
  };
}
