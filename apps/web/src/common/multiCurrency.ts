import {
  convertMinorUnits,
  formatMinorUnits,
  type CurrencyCode,
  type ExchangeRateSnapshotLike,
} from "@billmates/core";

import { sortByDisplayCurrency, type CurrencySignedAmount } from "./currencyGroups";
export * from "./currencyGroups";
/**
 * Format a list of positive minor-unit amounts joined by ` + `, appending an
 * approximate converted total (`≈ ...`) when multiple currencies or a foreign
 * currency can be completely converted to `displayCurrency`.
 */
export function formatMultiCurrencySum(args: {
  readonly amounts: ReadonlyArray<{
    readonly currency: CurrencyCode;
    readonly amountMinor: number;
  }>;
  readonly displayCurrency: CurrencyCode;
  readonly snapshot?: ExchangeRateSnapshotLike | null;
}): {
  readonly text: string;
  readonly approxMinor: number | null;
} {
  const positive = args.amounts
    .filter((entry) => entry.amountMinor > 0)
    .sort((a, b) => sortByDisplayCurrency(a, b, args.displayCurrency));

  if (positive.length === 0) {
    return { text: formatMinorUnits(0, args.displayCurrency), approxMinor: 0 };
  }

  const partsText = positive.map((entry) => formatMinorUnits(entry.amountMinor, entry.currency)).join(" + ");

  const needsConversion = positive.length > 1 || positive[0]!.currency !== args.displayCurrency;

  let approxMinor: number | null = null;
  if (needsConversion && args.snapshot) {
    let total = 0;
    let complete = true;
    for (const entry of positive) {
      const converted = convertMinorUnits(
        entry.amountMinor,
        entry.currency,
        args.displayCurrency,
        args.snapshot,
      );
      if (converted === null) {
        complete = false;
        break;
      }
      total += converted;
    }
    if (complete) {
      approxMinor = total;
    }
  }

  return {
    text:
      approxMinor !== null
        ? `${partsText} ≈ ${formatMinorUnits(approxMinor, args.displayCurrency)}`
        : partsText,
    approxMinor,
  };
}

interface BalancePart {
  readonly label: string;
  readonly amount: string;
  readonly tone: "positive" | "negative" | "neutral";
}

/** Keep each direction separate, even if the converted net has the opposite sign. */
export function formatSignedMultiCurrency(args: {
  readonly entries: ReadonlyArray<CurrencySignedAmount>;
  readonly displayCurrency: CurrencyCode;
  readonly snapshot?: ExchangeRateSnapshotLike | null;
  readonly positivePrefix: string;
  readonly negativePrefix: string;
}) {
  const nonzero = args.entries.filter((e) => e.amountMinor !== 0);
  if (nonzero.length === 0) return null;

  const positives = nonzero.filter((e) => e.amountMinor > 0);
  const negatives = nonzero.filter((e) => e.amountMinor < 0);
  const mixed = positives.length > 0 && negatives.length > 0;
  const parts: BalancePart[] = [];
  let approxNetMinor: number | null = null;
  for (const [positive, entries] of [[true, positives], [false, negatives]] as const) {
    if (!entries.length) continue;
    const formatted = formatMultiCurrencySum({
      amounts: entries.map((e) => ({ currency: e.currency, amountMinor: Math.abs(e.amountMinor) })),
      displayCurrency: args.displayCurrency,
      snapshot: mixed ? null : args.snapshot,
    });
    const prefix = positive
      ? args.positivePrefix
      : mixed
        ? ` · ${args.negativePrefix.replace(/^./, (first) => first.toLowerCase())}`
        : args.negativePrefix;
    parts.push({
      label: `${prefix} `,
      amount: formatted.text,
      tone: positive ? "positive" : "negative",
    });
    if (formatted.approxMinor !== null) {
      approxNetMinor = positive ? formatted.approxMinor : -formatted.approxMinor;
    }
  }

  if (mixed && args.snapshot && nonzero.some((e) => e.currency !== args.displayCurrency)) {
    approxNetMinor = 0;
    for (const e of nonzero) {
      const converted = convertMinorUnits(e.amountMinor, e.currency, args.displayCurrency, args.snapshot);
      if (converted === null) {
        approxNetMinor = null;
        break;
      }
      approxNetMinor += converted;
    }
    if (approxNetMinor !== null) {
      const prefix = approxNetMinor > 0 ? args.positivePrefix : args.negativePrefix;
      parts.push({
        label: approxNetMinor === 0 ? " ≈ " : ` ≈ ${prefix} `,
        amount: formatMinorUnits(Math.abs(approxNetMinor), args.displayCurrency),
        tone: approxNetMinor === 0 ? "neutral" : approxNetMinor > 0 ? "positive" : "negative",
      });
    }
  }
  return { parts, approxNetMinor };
}
