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

/**
 * Format signed per-currency amounts for a single person or friend relationship.
 * Positive values mean "owed to you / is owed"; negative means "you owe / owes".
 *
 * Returns a single consolidated line:
 * - Same direction: `{ label, tone, text }` (e.g. `Owes you ₹950 + $10 ≈ ₹1,780`)
 * - Mixed directions: splits into positive and negative groups on one line,
 *   still appending `≈` converted net when a complete snapshot is available.
 */
export function formatSignedMultiCurrency(args: {
  readonly entries: ReadonlyArray<CurrencySignedAmount>;
  readonly displayCurrency: CurrencyCode;
  readonly snapshot?: ExchangeRateSnapshotLike | null;
  readonly positivePrefix: string;
  readonly negativePrefix: string;
}): {
  readonly tone: "positive" | "negative" | "neutral";
  readonly text: string;
  readonly approxNetMinor: number | null;
} | null {
  const nonzero = args.entries
    .filter((e) => e.amountMinor !== 0)
    .sort((a, b) => sortByDisplayCurrency(a, b, args.displayCurrency));
  if (nonzero.length === 0) return null;

  const positives = nonzero.filter((e) => e.amountMinor > 0);
  const negatives = nonzero.filter((e) => e.amountMinor < 0);

  if (negatives.length === 0) {
    const formatted = formatMultiCurrencySum({
      amounts: positives.map((e) => ({
        currency: e.currency,
        amountMinor: e.amountMinor,
      })),
      displayCurrency: args.displayCurrency,
      snapshot: args.snapshot,
    });
    return {
      tone: "positive",
      text: `${args.positivePrefix} ${formatted.text}`,
      approxNetMinor: formatted.approxMinor,
    };
  }

  if (positives.length === 0) {
    const formatted = formatMultiCurrencySum({
      amounts: negatives.map((e) => ({
        currency: e.currency,
        amountMinor: -e.amountMinor,
      })),
      displayCurrency: args.displayCurrency,
      snapshot: args.snapshot,
    });
    return {
      tone: "negative",
      text: `${args.negativePrefix} ${formatted.text}`,
      approxNetMinor: formatted.approxMinor !== null ? -formatted.approxMinor : null,
    };
  }

  // Mixed directions across currencies: show both directions in one compact line.
  const posText = positives.map((e) => formatMinorUnits(e.amountMinor, e.currency)).join(" + ");
  const negText = negatives.map((e) => formatMinorUnits(-e.amountMinor, e.currency)).join(" + ");

  let approxNetMinor: number | null = null;
  if (args.snapshot) {
    let total = 0;
    let complete = true;
    for (const e of nonzero) {
      const converted = convertMinorUnits(e.amountMinor, e.currency, args.displayCurrency, args.snapshot);
      if (converted === null) {
        complete = false;
        break;
      }
      total += converted;
    }
    if (complete) approxNetMinor = total;
  }

  let text = `${args.positivePrefix} ${posText} · ${args.negativePrefix.toLowerCase()} ${negText}`;
  if (approxNetMinor !== null) {
    if (approxNetMinor > 0) {
      text += ` ≈ ${args.positivePrefix} ${formatMinorUnits(approxNetMinor, args.displayCurrency)}`;
    } else if (approxNetMinor < 0) {
      text += ` ≈ ${args.negativePrefix} ${formatMinorUnits(-approxNetMinor, args.displayCurrency)}`;
    } else {
      text += ` ≈ ${formatMinorUnits(0, args.displayCurrency)}`;
    }
  }

  return {
    tone:
      approxNetMinor === null || approxNetMinor === 0
        ? "neutral"
        : approxNetMinor > 0
          ? "positive"
          : "negative",
    text,
    approxNetMinor,
  };
}
