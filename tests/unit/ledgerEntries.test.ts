import { describe, expect, it } from "vitest";
import type {
  ExpenseRecord,
  SettlementRecord,
} from "../../packages/schemas/src";
import {
  buildLedgerGroups,
  DEFAULT_LEDGER_FILTERS,
  hasActiveLedgerFilters,
  matchesDateRange,
  matchesSettlement,
  myExpenseNetMinor,
} from "../../apps/web/src/common/ledgerEntries";

const baseExpense = (
  overrides: Partial<ExpenseRecord> = {},
): ExpenseRecord => ({
  expenseId: "exp-1",
  scopeId: "g-1",
  scopeType: "group",
  groupId: "g-1",
  groupName: "Trip",
  description: "Dinner",
  currency: "INR",
  totalMinor: 90000,
  splitMethod: "equal",
  category: "Food & Dining",
  tags: ["trip"],
  participants: [
    {
      personId: "me",
      displayName: "Anay",
      paidMinor: 90000,
      shareMinor: 30000,
    },
    {
      personId: "alex",
      displayName: "Alex",
      paidMinor: 0,
      shareMinor: 30000,
    },
    {
      personId: "sam",
      displayName: "Sam",
      paidMinor: 0,
      shareMinor: 30000,
    },
  ],
  participantIds: ["me", "alex", "sam"],
  pairAllocations: [],
  authorizedUids: ["me", "alex", "sam"],
  status: "active",
  version: 1,
  expenseDate: "2026-12-10T19:30:00.000Z",
  createdBy: "me",
  createdByName: "Anay",
  sourceChannel: "web",
  sourceLabel: "Web",
  deletedAt: null,
  deletedBy: null,
  deletedByName: null,
  createdAt: "2026-12-10T19:30:00.000Z",
  updatedAt: "2026-12-10T19:30:00.000Z",
  ...overrides,
});

const baseSettlement = (
  overrides: Partial<SettlementRecord> = {},
): SettlementRecord => ({
  settlementId: "set-1",
  scopeId: "g-1",
  scopeType: "group",
  groupId: "g-1",
  groupName: "Trip",
  currency: "INR",
  fromPersonId: "alex",
  fromName: "Alex",
  toPersonId: "me",
  toName: "Anay",
  amountMinor: 30000,
  note: "UPI transfer",
  settlementDate: "2026-12-15T10:00:00.000Z",
  authorizedUids: ["me", "alex"],
  status: "active",
  createdBy: "alex",
  createdByName: "Alex",
  sourceChannel: "web",
  sourceLabel: "Web",
  deletedAt: null,
  deletedBy: null,
  createdAt: "2026-12-15T10:00:00.000Z",
  updatedAt: "2026-12-15T10:00:00.000Z",
  ...overrides,
});

const isSelf = (id: string) => id === "me";

describe("ledgerEntries", () => {
  it("merges expenses and settlements sorted newest-first and grouped by day", () => {
    const now = new Date("2026-12-16T12:00:00");
    const lastYearExpense = baseExpense({
      expenseId: "exp-prev-year",
      description: "Flight",
      expenseDate: "2025-11-28T12:00:00",
    });
    const earlierSameDay = baseExpense({
      expenseId: "exp-dec-15",
      description: "Dinner",
      expenseDate: "2026-12-15T09:00:00",
    });
    const laterSameDaySettlement = baseSettlement({
      settlementId: "set-dec-15",
      settlementDate: "2026-12-15T10:00:00",
    });
    const todayExpense = baseExpense({
      expenseId: "exp-today",
      description: "Coffee",
      expenseDate: "2026-12-16T08:30:00",
    });

    const result = buildLedgerGroups(
      [lastYearExpense, earlierSameDay, todayExpense],
      [laterSameDaySettlement],
      "",
      "",
      isSelf,
      now,
    );

    expect(result.totalCount).toBe(4);
    expect(result.groups.map((g) => g.dayKey)).toEqual([
      "2026-12-16",
      "2026-12-15",
      "2025-11-28",
    ]);
    expect(result.groups.map((g) => g.label)).toEqual([
      "Today · Wed, 16 Dec",
      "Yesterday · Tue, 15 Dec",
      "Fri, 28 Nov 2025",
    ]);
    expect(result.groups[0]!.entries.map((e) => e.key)).toEqual([
      "expense:exp-today",
    ]);
    expect(result.groups[1]!.entries.map((e) => e.key)).toEqual([
      "settlement:set-dec-15",
      "expense:exp-dec-15",
    ]);
    expect(result.groups[2]!.entries.map((e) => e.key)).toEqual([
      "expense:exp-prev-year",
    ]);
  });

  it("filters repayments by search text and excludes them when a category filter is active", () => {
    const s = baseSettlement();
    expect(matchesSettlement(s, "repayment", "", isSelf)).toBe(true);
    expect(matchesSettlement(s, "alex you", "", isSelf)).toBe(true);
    expect(matchesSettlement(s, "upi", "", isSelf)).toBe(true);
    expect(matchesSettlement(s, "unknown", "", isSelf)).toBe(false);
    expect(matchesSettlement(s, "", "Food & Dining", isSelf)).toBe(false);
  });

  it("computes positive for lent, negative for owed, and null when not involved", () => {
    expect(myExpenseNetMinor(baseExpense(), isSelf)).toBe(60000);
    expect(
      myExpenseNetMinor(
        baseExpense({
          participants: [
            {
              personId: "me",
              displayName: "Anay",
              paidMinor: 0,
              shareMinor: 30000,
            },
            {
              personId: "alex",
              displayName: "Alex",
              paidMinor: 90000,
              shareMinor: 60000,
            },
          ],
        }),
        isSelf,
      ),
    ).toBe(-30000);
    expect(
      myExpenseNetMinor(
        baseExpense({
          participants: [
            {
              personId: "alex",
              displayName: "Alex",
              paidMinor: 90000,
              shareMinor: 90000,
            },
          ],
        }),
        isSelf,
      ),
    ).toBeNull();
    expect(
      myExpenseNetMinor(
        baseExpense({
          splitMethod: "imported_net",
          importedNet: {
            source: "splitwise",
            sourceRowId: "row-1",
            netAllocations: [
              { personId: "me", displayName: "Anay", netMinor: -1500 },
              { personId: "alex", displayName: "Alex", netMinor: 1500 },
            ],
          },
        }),
        isSelf,
      ),
    ).toBe(-1500);
  });

  it("hides deleted expenses and undone settlements by default and shows them when enabled", () => {
    const activeExp = baseExpense({ expenseId: "exp-active" });
    const deletedExp = baseExpense({
      expenseId: "exp-deleted",
      status: "deleted",
    });
    const activeSet = baseSettlement({ settlementId: "set-active" });
    const undoneSet = baseSettlement({
      settlementId: "set-undone",
      status: "deleted",
    });

    const hidden = buildLedgerGroups(
      [activeExp, deletedExp],
      [activeSet, undoneSet],
      "",
      DEFAULT_LEDGER_FILTERS,
      isSelf,
    );
    expect(hidden.totalCount).toBe(4);
    expect(hidden.hiddenDeletedCount).toBe(2);
    expect(hidden.entries.map((e) => e.key)).toEqual([
      "settlement:set-active",
      "expense:exp-active",
    ]);

    const shown = buildLedgerGroups(
      [activeExp, deletedExp],
      [activeSet, undoneSet],
      "",
      { ...DEFAULT_LEDGER_FILTERS, showDeleted: true },
      isSelf,
    );
    expect(shown.hiddenDeletedCount).toBe(0);
    expect(shown.entries.map((e) => e.key)).toEqual([
      "settlement:set-active",
      "settlement:set-undone",
      "expense:exp-active",
      "expense:exp-deleted",
    ]);
  });

  it("filters expenses and settlements by inclusive date range", () => {
    const early = baseExpense({
      expenseId: "exp-early",
      expenseDate: "2026-11-30",
    });
    const inside = baseExpense({
      expenseId: "exp-inside",
      expenseDate: "2026-12-10",
    });
    const late = baseSettlement({
      settlementId: "set-late",
      settlementDate: "2026-12-20",
    });

    expect(matchesDateRange("2026-12-10", "2026-12-01", "2026-12-15")).toBe(
      true,
    );
    expect(matchesDateRange("2026-11-30", "2026-12-01", "2026-12-15")).toBe(
      false,
    );
    expect(matchesDateRange("2026-12-20", "2026-12-01", "2026-12-15")).toBe(
      false,
    );

    const ranged = buildLedgerGroups(
      [early, inside],
      [late],
      "",
      { dateFrom: "2026-12-01", dateTo: "2026-12-15" },
      isSelf,
    );
    expect(ranged.entries.map((e) => e.key)).toEqual(["expense:exp-inside"]);

    expect(hasActiveLedgerFilters(DEFAULT_LEDGER_FILTERS)).toBe(false);
    expect(
      hasActiveLedgerFilters({ ...DEFAULT_LEDGER_FILTERS, showDeleted: true }),
    ).toBe(true);
    expect(
      hasActiveLedgerFilters({
        ...DEFAULT_LEDGER_FILTERS,
        dateFrom: "2026-12-01",
      }),
    ).toBe(true);
  });
});
