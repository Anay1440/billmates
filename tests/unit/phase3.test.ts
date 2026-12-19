import { describe, expect, it } from "vitest";
import {
  canonicalPairKey,
  computeEqualExpenseShares,
  parseDecimalToMinorUnits,
  simplifyBalances,
  validateAndComputeLedgerDeltas,
} from "../../packages/core/src";
import {
  approveMcpConsentInputSchema,
  createEqualExpenseInputSchema,
} from "../../packages/schemas/src";

describe("Phase 3 pure ledger math", () => {
  it("parses decimal strings into minor units without float drift", () => {
    expect(parseDecimalToMinorUnits("900", "INR")).toBe(90000);
    expect(parseDecimalToMinorUnits("900.5", "INR")).toBe(90050);
    expect(parseDecimalToMinorUnits("19.99", "USD")).toBe(1999);
    expect(parseDecimalToMinorUnits("500", "JPY")).toBe(500);
    expect(parseDecimalToMinorUnits("500.5", "JPY")).toBeNull();
    expect(parseDecimalToMinorUnits("0", "INR")).toBeNull();
    expect(parseDecimalToMinorUnits("-10", "INR")).toBeNull();
  });

  it("computes equal shares deterministically in participant order", () => {
    expect(computeEqualExpenseShares(90000, ["anay", "priya", "dev"])).toEqual([
      { personId: "anay", shareMinor: 30000 },
      { personId: "priya", shareMinor: 30000 },
      { personId: "dev", shareMinor: 30000 },
    ]);

    expect(computeEqualExpenseShares(100, ["a", "b", "c"])).toEqual([
      { personId: "a", shareMinor: 34 },
      { personId: "b", shareMinor: 33 },
      { personId: "c", shareMinor: 33 },
    ]);

    expect(() => computeEqualExpenseShares(100, ["a", "a"])).toThrow();
    expect(() => computeEqualExpenseShares(0, ["a"])).toThrow();
  });

  it("computes zero-sum net and bilateral pair deltas for the ₹900 lunch", () => {
    const shares = computeEqualExpenseShares(90000, ["anay", "priya", "dev"]);
    const result = validateAndComputeLedgerDeltas({
      totalMinor: 90000,
      contributions: [{ personId: "anay", paidMinor: 90000 }],
      shares,
    });

    expect(result.netDeltas).toEqual([
      { personId: "anay", deltaMinor: 60000 },
      { personId: "priya", deltaMinor: -30000 },
      { personId: "dev", deltaMinor: -30000 },
    ]);
    expect(
      result.netDeltas.reduce((acc, d) => acc + d.deltaMinor, 0),
    ).toBe(0);

    const priyaPair = canonicalPairKey("anay", "priya");
    const devPair = canonicalPairKey("anay", "dev");
    expect(result.pairDeltas).toEqual([
      {
        ...priyaPair,
        deltaMinor: priyaPair.personLow === "anay" ? 30000 : -30000,
      },
      {
        ...devPair,
        deltaMinor: devPair.personLow === "anay" ? 30000 : -30000,
      },
    ]);
  });

  it("computes multi-payer bilateral deltas and rejects unbalanced totals", () => {
    const result = validateAndComputeLedgerDeltas({
      totalMinor: 1000,
      contributions: [
        { personId: "anay", paidMinor: 700 },
        { personId: "priya", paidMinor: 300 },
      ],
      shares: [
        { personId: "anay", shareMinor: 500 },
        { personId: "priya", shareMinor: 250 },
        { personId: "dev", shareMinor: 250 },
      ],
    });
    expect(result.netDeltas).toEqual([
      { personId: "anay", deltaMinor: 200 },
      { personId: "priya", deltaMinor: 50 },
      { personId: "dev", deltaMinor: -250 },
    ]);
    expect(result.pairDeltas).toEqual([
      {
        pairKey: "anay__dev",
        personLow: "anay",
        personHigh: "dev",
        deltaMinor: 200,
      },
      {
        pairKey: "dev__priya",
        personLow: "dev",
        personHigh: "priya",
        deltaMinor: -50,
      },
    ]);

    expect(() =>
      validateAndComputeLedgerDeltas({
        totalMinor: 1000,
        contributions: [{ personId: "anay", paidMinor: 900 }],
        shares: [{ personId: "anay", shareMinor: 1000 }],
      }),
    ).toThrow();

    expect(() =>
      validateAndComputeLedgerDeltas({
        totalMinor: 1000,
        contributions: [{ personId: "anay", paidMinor: 1000 }],
        shares: [{ personId: "anay", shareMinor: 999 }],
      }),
    ).toThrow();
  });

  it("simplifies debts without altering zero-sum invariant", () => {
    expect(
      simplifyBalances([
        { personId: "A", netMinor: -500 },
        { personId: "B", netMinor: 0 },
        { personId: "C", netMinor: 500 },
      ]),
    ).toEqual([{ fromPersonId: "A", toPersonId: "C", amountMinor: 500 }]);
  });

  it("validates Phase 3 Zod schemas", () => {
    const expenseInput = createEqualExpenseInputSchema.parse({
      groupId: "grp_1",
      description: "Lunch",
      amountMinor: 90000,
      participantIds: ["anay", "priya", "dev"],
      retryKey: "key-1",
    });
    expect(expenseInput.scopeType).toBe("group");

    const consent = approveMcpConsentInputSchema.parse({
      clientId: "bm_cli_1",
      redirectUri: "http://127.0.0.1:4321/callback",
      codeChallenge: "a".repeat(43),
      codeChallengeMethod: "S256",
      accessMode: "read_write",
      groupAccessMode: "all",
    });
    expect(consent.allowedGroupIds).toEqual([]);
  });
});
