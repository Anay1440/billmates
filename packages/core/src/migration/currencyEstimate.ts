import { getCurrencyDefinition } from "../index";

export interface ExchangeRateSnapshotLike {
  readonly baseCurrency: string;
  /** 1 base unit equals rates[quote] quote units (provider convention). */
  readonly rates: Readonly<Record<string, number>>;
  readonly rateDate?: string | null;
  readonly fetchedAt?: string | null;
}

/**
 * Convert an amount from one currency to the snapshot's base display currency.
 * Returns null when the snapshot does not cover the source currency. Never used
 * for authoritative ledger writes.
 */
export function convertMinorUnits(
  amountMinor: number,
  fromCurrency: string,
  toCurrency: string,
  snapshot: ExchangeRateSnapshotLike | null | undefined,
): number | null {
  if (!Number.isSafeInteger(amountMinor)) return null;
  if (fromCurrency === toCurrency) return amountMinor;
  if (!snapshot || snapshot.baseCurrency !== toCurrency) return null;
  const rate = snapshot.rates[fromCurrency];
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
    return null;
  }
  const fromDef = getCurrencyDefinition(fromCurrency);
  const toDef = getCurrencyDefinition(toCurrency);
  if (!fromDef || !toDef) return null;
  const major = amountMinor / 10 ** fromDef.minorUnits;
  const baseMajor = major / rate;
  const baseMinor = baseMajor * 10 ** toDef.minorUnits;
  const rounded = Math.sign(baseMinor) * Math.round(Math.abs(baseMinor));
  return Number.isSafeInteger(rounded) ? rounded : null;
}

export interface CurrencyEstimateCurrencyBreakdown {
  currency: string;
  netMinor: number;
  oweMinor: number;
  owedMinor: number;
  convertedNetMinor: number | null;
  convertedOweMinor: number | null;
  convertedOwedMinor: number | null;
  rate: number | null;
}

export interface CurrencyEstimateSummary {
  displayCurrency: string;
  complete: boolean;
  missingCurrencies: string[];
  originals: CurrencyEstimateCurrencyBreakdown[];
  convertedNetMinor: number;
  convertedOweMinor: number;
  convertedOwedMinor: number;
  rateDate: string | null;
  fetchedAt: string | null;
}

export function summarizeCurrencyEstimate(args: {
  balances: ReadonlyArray<{
    readonly currency: string;
    readonly netMinor: number;
  }>;
  displayCurrency: string;
  snapshot: ExchangeRateSnapshotLike | null | undefined;
}): CurrencyEstimateSummary {
  const totals = new Map<
    string,
    { netMinor: number; oweMinor: number; owedMinor: number }
  >();
  for (const balance of args.balances) {
    const entry = totals.get(balance.currency) ?? {
      netMinor: 0,
      oweMinor: 0,
      owedMinor: 0,
    };
    entry.netMinor += balance.netMinor;
    if (balance.netMinor < 0) entry.oweMinor += -balance.netMinor;
    if (balance.netMinor > 0) entry.owedMinor += balance.netMinor;
    totals.set(balance.currency, entry);
  }

  const snapshot =
    args.snapshot && args.snapshot.baseCurrency === args.displayCurrency
      ? args.snapshot
      : null;
  const missing = new Set<string>();
  const originals: CurrencyEstimateCurrencyBreakdown[] = [];
  let convertedNetMinor = 0;
  let convertedOweMinor = 0;
  let convertedOwedMinor = 0;

  for (const [currency, entry] of Array.from(totals.entries()).sort(
    ([a], [b]) => a.localeCompare(b),
  )) {
    const rate =
      currency === args.displayCurrency
        ? 1
        : snapshot && typeof snapshot.rates[currency] === "number"
          ? snapshot.rates[currency]!
          : null;
    const convertedNet = convertMinorUnits(
      entry.netMinor,
      currency,
      args.displayCurrency,
      snapshot,
    );
    const convertedOwe = convertMinorUnits(
      entry.oweMinor,
      currency,
      args.displayCurrency,
      snapshot,
    );
    const convertedOwed = convertMinorUnits(
      entry.owedMinor,
      currency,
      args.displayCurrency,
      snapshot,
    );
    if (
      (entry.netMinor !== 0 || entry.oweMinor !== 0 || entry.owedMinor !== 0) &&
      (convertedNet === null || convertedOwe === null || convertedOwed === null)
    ) {
      missing.add(currency);
    }
    originals.push({
      currency,
      netMinor: entry.netMinor,
      oweMinor: entry.oweMinor,
      owedMinor: entry.owedMinor,
      convertedNetMinor: convertedNet,
      convertedOweMinor: convertedOwe,
      convertedOwedMinor: convertedOwed,
      rate,
    });
    convertedNetMinor += convertedNet ?? 0;
    convertedOweMinor += convertedOwe ?? 0;
    convertedOwedMinor += convertedOwed ?? 0;
  }

  return {
    displayCurrency: args.displayCurrency,
    complete: missing.size === 0,
    missingCurrencies: Array.from(missing).sort(),
    originals,
    convertedNetMinor,
    convertedOweMinor,
    convertedOwedMinor,
    rateDate: snapshot?.rateDate ?? null,
    fetchedAt: snapshot?.fetchedAt ?? null,
  };
}
