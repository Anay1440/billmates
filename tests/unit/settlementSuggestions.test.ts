import type { BalanceRecord, PairBalanceRecord } from "../../packages/schemas/src";
import { describe, expect, it } from "vitest";
import {
  buildFriendSuggestedSettlements,
  buildGroupSuggestedSettlements,
} from "../../apps/web/src/common/settlementSuggestions";

const groupBalance = (
  personId: string,
  currency: "INR" | "USD",
  netMinor: number,
): BalanceRecord => ({
  balanceId: `${personId}:${currency}`,
  scopeId: "g1",
  scopeType: "group",
  groupId: "g1",
  personId,
  uid: personId,
  displayName: personId,
  currency,
  netMinor,
  authorizedUids: ["me", "priya", "dev"],
  updatedAt: "2026-01-01T00:00:00.000Z",
});

const pairBalance = (
  personLow: string,
  personHigh: string,
  currency: "INR" | "USD",
  amountMinor: number,
): PairBalanceRecord => ({
  pairId: `${personLow}:${personHigh}:${currency}`,
  scopeId: "g1",
  scopeType: "group",
  groupId: "g1",
  personLow,
  personLowName: personLow,
  personHigh,
  personHighName: personHigh,
  currency,
  amountMinor,
  authorizedUids: [personLow, personHigh],
  updatedAt: "2026-01-01T00:00:00.000Z",
});

describe("buildGroupSuggestedSettlements", () => {
  it("uses simplified transfers and includes obligations not involving me, ordered mine first", () => {
    const suggestions = buildGroupSuggestedSettlements({
      groupBalances: [
        groupBalance("me", "INR", 20000),
        groupBalance("priya", "INR", -50000),
        groupBalance("dev", "INR", 30000),
        groupBalance("me", "USD", -1000),
        groupBalance("dev", "USD", 1000),
      ],
      pairBalances: [],
      simplifyDebts: true,
      isActiveMember: true,
      defaultCurrency: "INR",
      isMePerson: (id) => id === "me",
    });

    // You owe first (USD), then owes you (INR), then third-party (INR)
    expect(suggestions).toEqual([
      {
        id: "me:dev:USD",
        fromPersonId: "me",
        toPersonId: "dev",
        amountMinor: 1000,
        currency: "USD",
      },
      {
        id: "priya:me:INR",
        fromPersonId: "priya",
        toPersonId: "me",
        amountMinor: 20000,
        currency: "INR",
      },
      {
        id: "priya:dev:INR",
        fromPersonId: "priya",
        toPersonId: "dev",
        amountMinor: 30000,
        currency: "INR",
      },
    ]);
  });

  it("uses bilateral pair balances when simplifyDebts is off", () => {
    const suggestions = buildGroupSuggestedSettlements({
      groupBalances: [],
      pairBalances: [
        pairBalance("dev", "priya", "INR", 15000), // priya owes dev
        pairBalance("me", "priya", "INR", -25000), // me owes priya
        pairBalance("dev", "me", "INR", 0),
      ],
      simplifyDebts: false,
      isActiveMember: true,
      defaultCurrency: "INR",
      isMePerson: (id) => id === "me",
    });

    expect(suggestions).toEqual([
      {
        id: "me:priya:INR",
        fromPersonId: "me",
        toPersonId: "priya",
        amountMinor: 25000,
        currency: "INR",
      },
      {
        id: "priya:dev:INR",
        fromPersonId: "priya",
        toPersonId: "dev",
        amountMinor: 15000,
        currency: "INR",
      },
    ]);
  });

  it("returns empty list when all balances are settled", () => {
    expect(
      buildGroupSuggestedSettlements({
        groupBalances: [groupBalance("me", "INR", 0), groupBalance("priya", "INR", 0)],
        pairBalances: [pairBalance("me", "priya", "INR", 0)],
        simplifyDebts: true,
        isActiveMember: true,
        defaultCurrency: "INR",
        isMePerson: (id) => id === "me",
      }),
    ).toEqual([]);
  });
});

describe("buildFriendSuggestedSettlements", () => {
  it("suggests standalone obligations only and skips group-only currencies", () => {
    const suggestions = buildFriendSuggestedSettlements({
      balances: [
        { currency: "EUR", totalMinor: 5000, standaloneMinor: 5000, groupMinor: 0 },
        { currency: "INR", totalMinor: -30000, standaloneMinor: -12000, groupMinor: -18000 },
        { currency: "USD", totalMinor: 2000, standaloneMinor: 0, groupMinor: 2000 },
      ],
      myPersonId: "me",
      friendPersonId: "priya",
      defaultCurrency: "INR",
    });

    expect(suggestions).toEqual([
      {
        id: "me:priya:INR",
        fromPersonId: "me",
        toPersonId: "priya",
        amountMinor: 12000,
        currency: "INR",
      },
      {
        id: "priya:me:EUR",
        fromPersonId: "priya",
        toPersonId: "me",
        amountMinor: 5000,
        currency: "EUR",
      },
    ]);
  });

  it("returns empty list when only group balances exist", () => {
    expect(
      buildFriendSuggestedSettlements({
        balances: [{ currency: "INR", totalMinor: 40000, standaloneMinor: 0, groupMinor: 40000 }],
        myPersonId: "me",
        friendPersonId: "priya",
        defaultCurrency: "INR",
      }),
    ).toEqual([]);
  });
});
