import {
  formatMinorUnits,
  splitEqually,
  allocateProportionally,
  parseDecimalToMinorUnits,
  parseNonNegativeDecimalToMinorUnits,
  type CurrencyCode,
} from "@billmates/core";
import { formatMinorInput } from "../common/AddExpenseSheetShared";

const PERCENT_SCALE = 10_000;
const PERCENT_TOTAL = 100 * PERCENT_SCALE;
const PERCENT_PATTERN = /^\d+(?:\.\d{1,4})?$/;

export interface SplitRemainderSuggestion {
  readonly personId: string;
  readonly inputValue: string;
  readonly displayValue: string;
}

function parsePercentScaled(raw: string): number | null {
  if (!PERCENT_PATTERN.test(raw)) return null;
  const [wholePart = "0", fracPart = ""] = raw.split(".");
  const scaled = Number(wholePart) * PERCENT_SCALE + Number(fracPart.padEnd(4, "0"));
  if (!Number.isSafeInteger(scaled) || scaled < 0 || scaled > PERCENT_TOTAL) {
    return null;
  }
  return scaled;
}

function formatPercentScaled(scaled: number): string {
  const whole = Math.floor(scaled / PERCENT_SCALE);
  const frac = String(scaled % PERCENT_SCALE)
    .padStart(4, "0")
    .replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : String(whole);
}

/**
 * Find the single empty participant in an exact split when all other
 * selected participants have valid non-negative amounts summing to at most
 * the expense total.
 */
export function getExactSplitRemainder({
  amount,
  currency,
  selectedIds,
  values,
}: {
  amount: string;
  currency: CurrencyCode;
  selectedIds: readonly string[];
  values: Record<string, string>;
}): SplitRemainderSuggestion | null {
  if (selectedIds.length < 2) return null;
  const totalMinor = parseDecimalToMinorUnits(amount, currency);
  if (totalMinor === null) return null;

  let emptyId: string | null = null;
  let filledSum = 0;
  let filledCount = 0;

  for (const pid of selectedIds) {
    const raw = values[pid]?.trim() ?? "";
    if (raw === "") {
      if (emptyId !== null) return null;
      emptyId = pid;
      continue;
    }
    const parsed = parseNonNegativeDecimalToMinorUnits(raw, currency);
    if (parsed === null) return null;
    filledSum += parsed;
    filledCount += 1;
  }

  if (emptyId === null || filledCount === 0) return null;
  const remainingMinor = totalMinor - filledSum;
  if (remainingMinor < 0) return null;

  return {
    personId: emptyId,
    inputValue: formatMinorInput(remainingMinor, currency),
    displayValue: formatMinorUnits(remainingMinor, currency),
  };
}

/**
 * Find the single empty participant in a percentage split when all other
 * selected participants have valid percentages (up to 4 decimals) summing
 * to at most 100%.
 */
export function getPercentageSplitRemainder({
  selectedIds,
  values,
}: {
  selectedIds: readonly string[];
  values: Record<string, string>;
}): SplitRemainderSuggestion | null {
  if (selectedIds.length < 2) return null;

  let emptyId: string | null = null;
  let filledSum = 0;
  let filledCount = 0;

  for (const pid of selectedIds) {
    const raw = values[pid]?.trim() ?? "";
    if (raw === "") {
      if (emptyId !== null) return null;
      emptyId = pid;
      continue;
    }
    const parsed = parsePercentScaled(raw);
    if (parsed === null) return null;
    filledSum += parsed;
    filledCount += 1;
  }

  if (emptyId === null || filledCount === 0) return null;
  const remainingScaled = PERCENT_TOTAL - filledSum;
  if (remainingScaled < 0) return null;

  const inputValue = formatPercentScaled(remainingScaled);
  return {
    personId: emptyId,
    inputValue,
    displayValue: `${inputValue}%`,
  };
}

// Blank rows receive the remainder. A typed zero explicitly opts out.
export function distributeSplit(
  ids: string[],
  values: Record<string, string>,
  totalMinor: number | null,
  currency: CurrencyCode,
  percent: boolean,
) {
  let remaining = percent ? PERCENT_TOTAL : totalMinor;
  if (remaining === null) return null;
  const empty: string[] = [];
  for (const id of ids) {
    const raw = values[id]?.trim();
    if (!raw) {
      empty.push(id);
      continue;
    }
    const units = percent ? parsePercentScaled(raw) : parseNonNegativeDecimalToMinorUnits(raw, currency);
    if (units === null) return null;
    remaining -= units;
  }
  if (remaining <= 0 || !empty.length) return null;
  const parts = splitEqually(remaining, empty.length);
  return Object.fromEntries(
    empty.map((id, i) => [
      id,
      percent ? formatPercentScaled(parts[i]!) : formatMinorInput(parts[i]!, currency),
    ]),
  );
}

export function partialPercentageShares(
  ids: string[],
  values: Record<string, string>,
  totalMinor: number | null,
) {
  if (!totalMinor) return [];
  const entries = [];
  let left = PERCENT_TOTAL;
  for (const personId of ids) {
    const units = parsePercentScaled(values[personId]?.trim() || "0");
    if (units === null || units > left) return [];
    left -= units;
    if (units) entries.push({ personId, percent: units / PERCENT_SCALE });
  }
  // Assign the unallocated portion to a temporary row for the same rounding as the ledger.
  if (!left) return [];
  const parts = allocateProportionally(totalMinor, [
    ...entries.map((row) => row.percent),
    left / PERCENT_SCALE,
  ]);
  return entries.map(({ personId }, index) => ({ personId, shareMinor: parts[index]! }));
}
