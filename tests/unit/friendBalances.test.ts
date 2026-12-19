import { describe, expect, it } from "vitest";
import type { PairBalanceRecord } from "../../packages/schemas/src";
import { computeFriendBalances } from "../../apps/web/src/utils/friendBalances";

function makePair(overrides: Partial<PairBalanceRecord>): PairBalanceRecord {
  return {
    pairId: overrides.pairId ?? "pair_1",
    scopeId: overrides.scopeId ?? "standalone_a__b",
    scopeType: overrides.scopeType ?? "standalone",
    groupId: overrides.groupId ?? null,
    currency: overrides.currency ?? "INR",
    personLow: overrides.personLow ?? "alice",
    personHigh: overrides.personHigh ?? "bob",
    personLowName: overrides.personLowName ?? "Alice",
    personHighName: overrides.personHighName ?? "Bob",
    amountMinor: overrides.amountMinor ?? 0,
    authorizedUids: overrides.authorizedUids ?? ["alice", "bob"],
    updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00.000Z",
  };
}

describe("computeFriendBalances", () => {
  it("returns empty when all matching balances are zero", () => {
    const result = computeFriendBalances({
      pairBalances: [
        makePair({ scopeType: "standalone", amountMinor: 0 }),
        makePair({
          pairId: "pair_2",
          scopeType: "group",
          groupId: "g1",
          scopeId: "g1",
          amountMinor: 0,
        }),
      ],
      myIds: new Set(["alice"]),
      otherIds: new Set(["bob"]),
    });

    expect(result).toEqual([]);
  });

  it("includes group pair balances when there is no standalone balance", () => {
    const result = computeFriendBalances({
      pairBalances: [
        makePair({
          pairId: "grp_1",
          scopeType: "group",
          groupId: "goa",
          scopeId: "goa",
          personLow: "alice",
          personHigh: "bob",
          amountMinor: 50000,
        }),
      ],
      myIds: new Set(["alice"]),
      otherIds: new Set(["bob"]),
    });

    expect(result).toEqual([
      {
        currency: "INR",
        totalMinor: 50000,
        standaloneMinor: 0,
        groupMinor: 50000,
      },
    ]);
  });

  it("sums standalone and group balances within the same currency", () => {
    const result = computeFriendBalances({
      pairBalances: [
        makePair({
          pairId: "st_1",
          scopeType: "standalone",
          personLow: "alice",
          personHigh: "bob",
          amountMinor: 20000,
        }),
        makePair({
          pairId: "grp_1",
          scopeType: "group",
          groupId: "goa",
          scopeId: "goa",
          personLow: "alice",
          personHigh: "bob",
          amountMinor: 35000,
        }),
      ],
      myIds: new Set(["alice"]),
      otherIds: new Set(["bob"]),
    });

    expect(result).toEqual([
      {
        currency: "INR",
        totalMinor: 55000,
        standaloneMinor: 20000,
        groupMinor: 35000,
      },
    ]);
  });

  it("preserves non-zero standalone and group amounts when they offset each other", () => {
    const result = computeFriendBalances({
      pairBalances: [
        makePair({
          pairId: "st_1",
          scopeType: "standalone",
          personLow: "alice",
          personHigh: "bob",
          amountMinor: 20000,
        }),
        makePair({
          pairId: "grp_1",
          scopeType: "group",
          groupId: "goa",
          scopeId: "goa",
          personLow: "alice",
          personHigh: "bob",
          amountMinor: -20000,
        }),
      ],
      myIds: new Set(["alice"]),
      otherIds: new Set(["bob"]),
    });

    expect(result).toEqual([
      {
        currency: "INR",
        totalMinor: 0,
        standaloneMinor: 20000,
        groupMinor: -20000,
      },
    ]);
  });

  it("flips the sign when the signed-in user is personHigh", () => {
    const result = computeFriendBalances({
      pairBalances: [
        makePair({
          personLow: "bob",
          personHigh: "zara",
          amountMinor: 15000,
        }),
      ],
      myIds: new Set(["zara"]),
      otherIds: new Set(["bob"]),
    });

    expect(result).toEqual([
      {
        currency: "INR",
        totalMinor: -15000,
        standaloneMinor: -15000,
        groupMinor: 0,
      },
    ]);
  });

  it("ignores unrelated group pair balances between other members", () => {
    const result = computeFriendBalances({
      pairBalances: [
        makePair({
          pairId: "grp_other",
          scopeType: "group",
          groupId: "goa",
          scopeId: "goa",
          personLow: "bob",
          personHigh: "charlie",
          amountMinor: 90000,
          authorizedUids: ["alice", "bob", "charlie"],
        }),
      ],
      myIds: new Set(["alice"]),
      otherIds: new Set(["bob"]),
    });

    expect(result).toEqual([]);
  });

  it("keeps different currencies separated", () => {
    const result = computeFriendBalances({
      pairBalances: [
        makePair({ pairId: "usd", currency: "USD", amountMinor: 1000 }),
        makePair({
          pairId: "inr",
          currency: "INR",
          scopeType: "group",
          groupId: "g1",
          scopeId: "g1",
          amountMinor: -2500,
        }),
      ],
      myIds: new Set(["alice"]),
      otherIds: new Set(["bob"]),
    });

    expect(result).toEqual([
      {
        currency: "INR",
        totalMinor: -2500,
        standaloneMinor: 0,
        groupMinor: -2500,
      },
      {
        currency: "USD",
        totalMinor: 1000,
        standaloneMinor: 1000,
        groupMinor: 0,
      },
    ]);
  });

  it("matches claimed guest IDs on either side", () => {
    const result = computeFriendBalances({
      pairBalances: [
        makePair({
          pairId: "guest_pair",
          scopeType: "group",
          groupId: "g1",
          scopeId: "g1",
          personLow: "guest_alice",
          personHigh: "guest_bob",
          amountMinor: 12000,
          authorizedUids: ["alice", "bob"],
        }),
      ],
      myIds: new Set(["alice", "guest_alice"]),
      otherIds: new Set(["bob", "guest_bob"]),
    });

    expect(result).toEqual([
      {
        currency: "INR",
        totalMinor: 12000,
        standaloneMinor: 0,
        groupMinor: 12000,
      },
    ]);
  });
});
