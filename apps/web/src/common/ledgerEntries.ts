import { format, isValid, parseISO } from "date-fns";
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

export interface LedgerMonthGroup {
  monthKey: string;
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

// Cached lists can predate the expenseDate index. Compare instants, including
// offsets, and keep the ledger's creation-time tie break before truncating.
export function recentActiveExpenses<T extends Pick<ExpenseRecord, "status" | "expenseDate" | "createdAt">>(
  expenses: readonly T[],
) {
  return expenses
    .filter((expense) => expense.status === "active")
    .sort((a, b) =>
      parseTimestamp(b.expenseDate) - parseTimestamp(a.expenseDate) ||
      parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt),
    )
    .slice(0, 10);
}

function monthInfo(value: string): { key: string; label: string } {
  const parsed = parseISO(value);
  if (!isValid(parsed)) {
    return { key: "unknown", label: "Unknown date" };
  }
  return {
    key: format(parsed, "yyyy-MM"),
    label: format(parsed, "MMMM yyyy"),
  };
}

export function buildLedgerGroups(
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[],
  search: string,
  categoryOrFilters: string | Partial<LedgerFilters>,
  isSelf: (id: string) => boolean,
): {
  entries: LedgerEntry[];
  groups: LedgerMonthGroup[];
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

  entries.sort((a, b) => {
    const diff = parseTimestamp(b.date) - parseTimestamp(a.date);
    if (diff !== 0) return diff;
    return parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt);
  });

  const groups: LedgerMonthGroup[] = [];
  const byKey = new Map<string, LedgerMonthGroup>();
  for (const entry of entries) {
    const { key, label } = monthInfo(entry.date);
    let group = byKey.get(key);
    if (!group) {
      group = { monthKey: key, label, entries: [] };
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
