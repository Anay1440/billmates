import { format, isSameDay, isValid, parseISO, subDays } from "date-fns";
import type { ExpenseRecord, SettlementRecord } from "@billmates/schemas";
import { matchesExpense } from "../utils/expenseSearch";
import { localExpenseTime } from "./expenseTime";

export type LedgerEntry =
  | {
      kind: "expense";
      key: string;
      date: string;
      createdAt: string;
      expense: ExpenseRecord;
    }
  | {
      kind: "settlement";
      key: string;
      date: string;
      createdAt: string;
      settlement: SettlementRecord;
    };

export interface LedgerDayGroup {
  dayKey: string;
  label: string;
  entries: LedgerEntry[];
}

export interface LedgerFilters {
  category: string;
  dateFrom: string;
  dateTo: string;
  showDeleted: boolean;
}

export const DEFAULT_LEDGER_FILTERS: LedgerFilters = {
  category: "",
  dateFrom: "",
  dateTo: "",
  showDeleted: false,
};

export function hasActiveLedgerFilters(filters: LedgerFilters): boolean {
  return Boolean(
    filters.category ||
      filters.dateFrom ||
      filters.dateTo ||
      filters.showDeleted,
  );
}

export function matchesDateRange(
  value: string,
  dateFrom: string,
  dateTo: string,
): boolean {
  if (!dateFrom && !dateTo) return true;
  const parsed = parseISO(value);
  if (!isValid(parsed)) return false;
  const day = format(parsed, "yyyy-MM-dd");
  if (dateFrom && day < dateFrom) return false;
  if (dateTo && day > dateTo) return false;
  return true;
}

export function matchesSettlement(
  settlement: Pick<
    SettlementRecord,
    | "fromPersonId"
    | "fromName"
    | "toPersonId"
    | "toName"
    | "note"
    | "currency"
    | "settlementDate"
  >,
  search: string,
  category: string,
  isSelf: (id: string) => boolean,
): boolean {
  if (category) return false;
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const fields = [
    "repayment",
    "settlement",
    settlement.fromName + (isSelf(settlement.fromPersonId) ? " you" : ""),
    settlement.toName + (isSelf(settlement.toPersonId) ? " you" : ""),
    settlement.note ?? "",
    settlement.currency,
    localExpenseTime(settlement.settlementDate),
  ]
    .join(" ")
    .toLowerCase();
  return terms.every((term) => fields.includes(term));
}

export function myExpenseNetMinor(
  expense: Pick<ExpenseRecord, "splitMethod" | "participants" | "importedNet">,
  isSelf: (id: string) => boolean,
): number | null {
  if (expense.splitMethod === "imported_net") {
    const alloc = expense.importedNet?.netAllocations.find((a) =>
      isSelf(a.personId),
    );
    return alloc ? alloc.netMinor : null;
  }
  const participant = expense.participants.find((p) => isSelf(p.personId));
  if (!participant) return null;
  return participant.paidMinor - participant.shareMinor;
}

function parseTimestamp(value: string): number {
  const parsed = parseISO(value);
  return isValid(parsed) ? parsed.getTime() : 0;
}

function dayInfo(value: string, now: Date): { key: string; label: string } {
  const parsed = parseISO(value);
  if (!isValid(parsed)) {
    return { key: "unknown", label: "Unknown date" };
  }
  const key = format(parsed, "yyyy-MM-dd");
  const showYear = parsed.getFullYear() !== now.getFullYear();
  const formatted = format(parsed, showYear ? "EEE, d MMM yyyy" : "EEE, d MMM");
  const label = isSameDay(parsed, now)
    ? `Today · ${formatted}`
    : isSameDay(parsed, subDays(now, 1))
      ? `Yesterday · ${formatted}`
      : formatted;
  return { key, label };
}

export function buildLedgerGroups(
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
  search: string,
  categoryOrFilters: string | Partial<LedgerFilters>,
  isSelf: (id: string) => boolean,
  now = new Date(),
): {
  entries: LedgerEntry[];
  groups: LedgerDayGroup[];
  totalCount: number;
  hiddenDeletedCount: number;
} {
  const filters: LedgerFilters =
    typeof categoryOrFilters === "string"
      ? { ...DEFAULT_LEDGER_FILTERS, category: categoryOrFilters }
      : { ...DEFAULT_LEDGER_FILTERS, ...categoryOrFilters };

  const entries: LedgerEntry[] = [];
  let hiddenDeletedCount = 0;

  for (const expense of expenses) {
    if (!filters.showDeleted && expense.status === "deleted") {
      hiddenDeletedCount += 1;
      continue;
    }
    if (
      matchesExpense(expense, search, filters.category, isSelf) &&
      matchesDateRange(expense.expenseDate, filters.dateFrom, filters.dateTo)
    ) {
      entries.push({
        kind: "expense",
        key: `expense:${expense.expenseId}`,
        date: expense.expenseDate,
        createdAt: expense.createdAt,
        expense,
      });
    }
  }
  for (const settlement of settlements) {
    if (!filters.showDeleted && settlement.status === "deleted") {
      hiddenDeletedCount += 1;
      continue;
    }
    if (
      matchesSettlement(settlement, search, filters.category, isSelf) &&
      matchesDateRange(
        settlement.settlementDate,
        filters.dateFrom,
        filters.dateTo,
      )
    ) {
      entries.push({
        kind: "settlement",
        key: `settlement:${settlement.settlementId}`,
        date: settlement.settlementDate,
        createdAt: settlement.createdAt,
        settlement,
      });
    }
  }

  // Parse each timestamp at most once even when many entries share a date.
  const times = new Map<string, number>();
  function time(value: string) {
    let result = times.get(value);
    if (result === undefined) {
      result = parseTimestamp(value);
      times.set(value, result);
    }
    return result;
  }
  entries.sort((a, b) => {
    const diff = time(b.date) - time(a.date);
    if (diff !== 0) return diff;
    return time(b.createdAt) - time(a.createdAt);
  });

  const groups: LedgerDayGroup[] = [];
  const byKey = new Map<string, LedgerDayGroup>();
  for (const entry of entries) {
    const { key, label } = dayInfo(entry.date, now);
    let group = byKey.get(key);
    if (!group) {
      group = { dayKey: key, label, entries: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.entries.push(entry);
  }

  return {
    entries,
    groups,
    totalCount: expenses.length + settlements.length,
    hiddenDeletedCount,
  };
}
