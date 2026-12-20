import { describe, expect, it } from "vitest";
import { parseItemizedSplitDetails } from "../../apps/web/src/utils/itemizedDetails";

type ExpenseRecord = Parameters<typeof parseItemizedSplitDetails>[0];

function makeExpense(overrides: Partial<ExpenseRecord> = {}): ExpenseRecord {
  return {
    expenseId: "exp_1",
    scopeId: "grp_1",
    scopeType: "group",
    groupId: "grp_1",
    groupName: "Trip",
    description: "Dinner",
    currency: "INR",
    totalMinor: 1100,
    splitMethod: "itemized",
    category: "Food & Dining",
    tags: [],
    participants: [
      { personId: "a", displayName: "Asha", paidMinor: 1100, shareMinor: 660 },
      { personId: "b", displayName: "Bala", paidMinor: 0, shareMinor: 440 },
    ],
    participantIds: ["a", "b"],
    pairAllocations: [],
    authorizedUids: ["a", "b"],
    status: "active",
    version: 1,
    expenseDate: "2026-12-20T12:00:00.000Z",
    createdBy: "a",
    createdByName: "Asha",
    sourceChannel: "web",
    sourceLabel: "Web",
    deletedAt: null,
    deletedBy: null,
    deletedByName: null,
    createdAt: "2026-12-20T12:00:00.000Z",
    updatedAt: "2026-12-20T12:00:00.000Z",
    ...overrides,
  };
}

describe("parseItemizedSplitDetails", () => {
  it("returns null for non-itemized expenses or missing items", () => {
    expect(parseItemizedSplitDetails(makeExpense({ splitMethod: "equal" }))).toBeNull();
    expect(parseItemizedSplitDetails(makeExpense({ splitDetails: undefined }))).toBeNull();
    expect(parseItemizedSplitDetails(makeExpense({ splitDetails: { items: [] } }))).toBeNull();
  });

  it("computes per-item allocations with remainder distribution and reads adjustments", () => {
    const details = parseItemizedSplitDetails(
      makeExpense({
        splitDetails: {
          items: [
            { description: "Pizza", amountMinor: 100, participantIds: ["a", "b", "c"] },
            { description: "", amountMinor: 900, participantIds: ["a", "b"] },
          ],
          discountMinor: 50,
          taxMinor: 100,
          tipMinor: 50,
          subtotals: { a: 484, b: 483, c: 33 },
        },
      }),
    );

    expect(details).toEqual({
      items: [
        {
          description: "Pizza",
          amountMinor: 100,
          allocations: [
            { personId: "a", shareMinor: 34 },
            { personId: "b", shareMinor: 33 },
            { personId: "c", shareMinor: 33 },
          ],
        },
        {
          description: "Item 2",
          amountMinor: 900,
          allocations: [
            { personId: "a", shareMinor: 450 },
            { personId: "b", shareMinor: 450 },
          ],
        },
      ],
      itemsSubtotalMinor: 1000,
      discountMinor: 50,
      taxMinor: 100,
      tipMinor: 50,
      subtotals: { a: 484, b: 483, c: 33 },
    });
  });

  it("falls back to computed subtotals when stored subtotals are absent", () => {
    const details = parseItemizedSplitDetails(
      makeExpense({
        splitDetails: {
          items: [{ description: "Tea", amountMinor: 200, participantIds: ["a", "b"] }],
        },
      }),
    );

    expect(details?.subtotals).toEqual({ a: 100, b: 100 });
    expect(details?.discountMinor).toBe(0);
    expect(details?.taxMinor).toBe(0);
    expect(details?.tipMinor).toBe(0);
  });
});
