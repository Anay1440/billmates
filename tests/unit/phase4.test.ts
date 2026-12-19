import { describe, expect, it } from "vitest";
import {
  allocateProportionally,
  computeExactExpenseShares,
  computeItemizedExpenseShares,
  computeLedgerTransitionDeltas,
  computePercentageExpenseShares,
  computeSettlementDeltas,
  computeWeightedExpenseShares,
  parseNonNegativeDecimalToMinorUnits,
  validateAndComputeLedgerDeltas,
} from "../../packages/core/src";
import {
  approveMcpActionInputSchema,
  createExpenseInputSchema,
  createInvitationInputSchema,
  editExpenseInputSchema,
  recordSettlementInputSchema,
  removeGuestInputSchema,
  removeGuestResultSchema,
} from "../../packages/schemas/src";

describe("Phase 4 split methods, itemization, transitions and settlements", () => {
  it("parses non-negative decimals including zero", () => {
    expect(parseNonNegativeDecimalToMinorUnits("0", "INR")).toBe(0);
    expect(parseNonNegativeDecimalToMinorUnits("12.5", "USD")).toBe(1250);
    expect(parseNonNegativeDecimalToMinorUnits("0", "JPY")).toBe(0);
    expect(parseNonNegativeDecimalToMinorUnits("-1", "USD")).toBeNull();
  });

  it("allocates proportionally with deterministic largest-remainder tie breaking", () => {
    expect(allocateProportionally(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateProportionally(0, [2, 1])).toEqual([0, 0]);
    expect(() => allocateProportionally(100, [0, 0])).toThrow();
  });

  it("computes exact, percentage and weighted splits and matches multi-payer scenario", () => {
    const weighted = computeWeightedExpenseShares(100000, [
      { personId: "anay", weight: 2 },
      { personId: "priya", weight: 1 },
      { personId: "dev", weight: 1 },
    ]);
    const exact = computeExactExpenseShares(100000, [
      { personId: "anay", shareMinor: 50000 },
      { personId: "priya", shareMinor: 25000 },
      { personId: "dev", shareMinor: 25000 },
    ]);
    const percent = computePercentageExpenseShares(100000, [
      { personId: "anay", percent: 50 },
      { personId: "priya", percent: 25 },
      { personId: "dev", percent: 25 },
    ]);

    expect(weighted).toEqual(exact);
    expect(percent).toEqual(exact);

    const deltas = validateAndComputeLedgerDeltas({
      totalMinor: 100000,
      contributions: [
        { personId: "anay", paidMinor: 70000 },
        { personId: "priya", paidMinor: 30000 },
      ],
      shares: weighted,
    });
    expect(deltas.netDeltas).toEqual([
      { personId: "anay", deltaMinor: 20000 },
      { personId: "priya", deltaMinor: 5000 },
      { personId: "dev", deltaMinor: -25000 },
    ]);
  });

  it("rejects invalid exact, percentage and weighted splits", () => {
    expect(() =>
      computeExactExpenseShares(1000, [
        { personId: "a", shareMinor: 400 },
        { personId: "b", shareMinor: 500 },
      ]),
    ).toThrow();

    expect(() =>
      computePercentageExpenseShares(1000, [
        { personId: "a", percent: 60 },
        { personId: "b", percent: 30 },
      ]),
    ).toThrow();

    expect(() =>
      computeWeightedExpenseShares(1000, [
        { personId: "a", weight: 0 },
        { personId: "b", weight: 0 },
      ]),
    ).toThrow();
  });

  it("computes the itemized bill walkthrough with proportional discount, tax and tip", () => {
    const itemized = computeItemizedExpenseShares({
      items: [
        { description: "Priya main", amountMinor: 30000, participantIds: ["priya"] },
        { description: "Dev main", amountMinor: 10000, participantIds: ["dev"] },
        {
          description: "Shared dish",
          amountMinor: 20000,
          participantIds: ["priya", "dev"],
        },
      ],
      discountMinor: 6000,
      taxMinor: 5400,
      tipMinor: 3600,
    });

    expect(itemized.itemsSubtotalMinor).toBe(60000);
    expect(itemized.subtotals).toEqual({ priya: 40000, dev: 20000 });
    expect(itemized.totalMinor).toBe(63000);
    expect(itemized.shares).toEqual([
      { personId: "priya", shareMinor: 42000 },
      { personId: "dev", shareMinor: 21000 },
    ]);
  });

  it("requires explicit adjustment allocations when itemized subtotals total zero", () => {
    expect(() =>
      computeItemizedExpenseShares({
        items: [{ amountMinor: 0, participantIds: ["priya", "dev"] }],
        taxMinor: 1000,
      }),
    ).toThrow(/explicit/i);

    const explicit = computeItemizedExpenseShares({
      items: [{ amountMinor: 0, participantIds: ["priya", "dev"] }],
      taxMinor: 1000,
      adjustmentAllocations: {
        tax: [
          { personId: "priya", shareMinor: 700 },
          { personId: "dev", shareMinor: 300 },
        ],
      },
    });
    expect(explicit.totalMinor).toBe(1000);
    expect(explicit.shares).toEqual([
      { personId: "priya", shareMinor: 700 },
      { personId: "dev", shareMinor: 300 },
    ]);
  });

  it("computes exact net and pair balance transitions across edits, deletes and settlements", () => {
    const original = validateAndComputeLedgerDeltas({
      totalMinor: 2000,
      contributions: [{ personId: "anay", paidMinor: 2000 }],
      shares: [
        { personId: "anay", shareMinor: 1000 },
        { personId: "priya", shareMinor: 1000 },
      ],
    });
    const revised = validateAndComputeLedgerDeltas({
      totalMinor: 2400,
      contributions: [{ personId: "anay", paidMinor: 2400 }],
      shares: [
        { personId: "anay", shareMinor: 1200 },
        { personId: "priya", shareMinor: 1200 },
      ],
    });

    const editTransition = computeLedgerTransitionDeltas(original, revised);
    expect(editTransition.netDeltas).toEqual([
      { personId: "anay", deltaMinor: 200 },
      { personId: "priya", deltaMinor: -200 },
    ]);
    expect(editTransition.pairDeltas).toEqual([
      {
        pairKey: "anay__priya",
        personLow: "anay",
        personHigh: "priya",
        deltaMinor: 200,
      },
    ]);

    const deleteTransition = computeLedgerTransitionDeltas(revised, null);
    expect(deleteTransition.netDeltas).toEqual([
      { personId: "anay", deltaMinor: -1200 },
      { personId: "priya", deltaMinor: 1200 },
    ]);

    const settlement = computeSettlementDeltas({
      fromPersonId: "priya",
      toPersonId: "anay",
      amountMinor: 1200,
    });
    expect(settlement.netDeltas).toEqual([
      { personId: "priya", deltaMinor: 1200 },
      { personId: "anay", deltaMinor: -1200 },
    ]);
    expect(settlement.pairDeltas).toEqual([
      {
        pairKey: "anay__priya",
        personLow: "anay",
        personHigh: "priya",
        deltaMinor: -1200,
      },
    ]);
  });

  it("validates Phase 4 Zod contracts", () => {
    const personal = createExpenseInputSchema.parse({
      scopeType: "personal",
      description: "Coffee",
      amountMinor: 15000,
      category: "Specialty Coffee",
      tags: ["morning", "work"],
      retryKey: "k1",
    });
    expect(personal.scopeType).toBe("personal");
    expect(personal.tags).toEqual(["morning", "work"]);

    const edit = editExpenseInputSchema.parse({
      expenseId: "exp_1",
      expectedVersion: 1,
      description: "Booking fixed",
      retryKey: "k2",
    });
    expect(edit.expectedVersion).toBe(1);

    const settle = recordSettlementInputSchema.parse({
      scopeType: "standalone",
      fromPersonId: "u2",
      toPersonId: "u1",
      amountMinor: 20000,
      currency: "INR",
      retryKey: "k3",
    });
    expect(settle.scopeType).toBe("standalone");

    const inv = createInvitationInputSchema.parse({
      kind: "guest_claim",
      guestId: "guest_1",
      invitedEmail: "dev@example.com",
    });
    expect(inv.kind).toBe("guest_claim");

    const appr = approveMcpActionInputSchema.parse({
      approvalId: "appr_1",
      decision: "approve",
    });
    expect(appr.decision).toBe("approve");

    const remIn = removeGuestInputSchema.parse({ guestId: " guest_1 " });
    expect(remIn.guestId).toBe("guest_1");
    expect(() => removeGuestInputSchema.parse({ guestId: "   " })).toThrow();
    const remOut = removeGuestResultSchema.parse({
      guestId: "guest_1",
      removed: true,
    });
    expect(remOut).toEqual({ guestId: "guest_1", removed: true });
  });
});
