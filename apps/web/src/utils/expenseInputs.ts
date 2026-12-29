import {
  calculateExpenseMinor,
  lineTotalMinor,
  adjustmentMinor,
  allocateProportionally,
  parseNonNegativeDecimalToMinorUnits,
  type CurrencyCode,
} from "@billmates/core";
import { formatMinorInput, type DraftItem } from "../common/AddExpenseSheetShared";

export type InputMap = Record<string, string>;
export function resolveMoney(raw: string, currency: CurrencyCode) {
  const minor = calculateExpenseMinor(raw, currency);
  return minor === null ? raw : formatMinorInput(minor, currency);
}
export function resolveMap(values: InputMap, currency: CurrencyCode) {
  return Object.fromEntries(Object.entries(values).map(([id, value]) => [id, resolveMoney(value, currency)]));
}
export function scaleAmounts(ids: string[], values: InputMap, total: number | null, currency: CurrencyCode) {
  if (!total) return null;

  const entries = [];
  for (const id of ids) {
    const amount = parseNonNegativeDecimalToMinorUnits(values[id] || "0", currency);
    if (amount === null) return null;
    if (amount) entries.push({ id, amount });
  }
  if (!entries.length || entries.reduce((sum, e) => sum + e.amount, 0) === total) return null;
  const parts = allocateProportionally(
    total,
    entries.map((e) => e.amount),
  );
  return {
    ...values,
    ...Object.fromEntries(entries.map((e, i) => [e.id, formatMinorInput(parts[i]!, currency)])),
  };
}

export function prepareItems(items: DraftItem[], currency: CurrencyCode) {
  let subtotal = 0;
  const lines = items.map((item) => {
    const line = lineTotalMinor(item.amount, item.quantity ?? "1", currency);
    subtotal += line ?? 0;
    return { ...item, amount: line === null ? "" : formatMinorInput(line, currency) };
  });
  function adjustment(value: string) {
    const minor = adjustmentMinor(value, subtotal, currency);
    return minor === null ? value : formatMinorInput(minor, currency);
  }
  return { lines, subtotal, adjustment };
}
