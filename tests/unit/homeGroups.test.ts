import { describe, expect, it } from "vitest";
import { recentActiveExpenses } from "../../apps/web/src/common/ledgerEntries";
import { directGroupAmounts, isViewerBalance } from "../../apps/web/src/common/viewerBalances";

describe("Home recent expenses", () => {
  it("sorts active rows by instant with a creation-time tie break before taking ten", () => {
    const older = Array.from({ length: 10 }, (_, id) => ({
      id,
      status: "active" as const,
      expenseDate: "2026-04-10T10:00:00Z",
      createdAt: "2026-05-01T00:00:00Z",
    }));
    const rows = [
      ...older,
      {
        id: 10,
        status: "active" as const,
        expenseDate: "2026-04-10T17:00:00+05:30",
        createdAt: "2026-04-10T10:00:00Z",
      },
      {
        id: 11,
        status: "active" as const,
        expenseDate: "2026-04-10T11:30:00Z",
        createdAt: "2026-04-10T12:00:00Z",
      },
      {
        id: 12,
        status: "active" as const,
        expenseDate: "2026-04-10T12:00:00Z",
        createdAt: "2026-04-10T09:00:00Z",
      },
      {
        id: 13,
        status: "deleted" as const,
        expenseDate: "2026-04-11T08:00:00Z",
        createdAt: "2026-04-11T08:00:00Z",
      },
    ];
    const recent = recentActiveExpenses(rows);
    expect(recent).toHaveLength(10);
    expect(recent.slice(0, 3).map((row) => row.id)).toEqual([12, 11, 10]);
    expect(rows[0]?.id).toBe(0);
  });
});

describe("viewer group balances", () => {
  const viewer = { uid: "me", claimedGuestIds: ["guest"] };
  it("includes the viewer and claimed identities but excludes other members", () => {
    expect(isViewerBalance({ uid: null, personId: "me" }, viewer)).toBe(true);
    expect(isViewerBalance({ uid: null, personId: "guest" }, viewer)).toBe(true);
    expect(isViewerBalance({ uid: "me", personId: "linked" }, viewer)).toBe(true);
    expect(isViewerBalance({ uid: "other", personId: "other" }, viewer)).toBe(false);
  });

  it("keeps direct debts in each direction even at zero net and ignores unrelated obligations", () => {
    const unrelated = { personLow: "a", personHigh: "b", currency: "INR" as const, amountMinor: 200 };
    expect(directGroupAmounts([unrelated], viewer)).toEqual([]);
    expect(
      directGroupAmounts(
        [
          unrelated,
          { ...unrelated, personHigh: "me" },
          { ...unrelated, personLow: "me", personHigh: "z", amountMinor: 100 },
          { ...unrelated, personLow: "guest", personHigh: "x", amountMinor: 100 },
          { ...unrelated, personLow: "guest", personHigh: "me" },
          { ...unrelated, personHigh: "guest", currency: "USD", amountMinor: -30 },
        ],
        viewer,
      ),
    ).toEqual([
      { currency: "INR", amountMinor: -200 },
      { currency: "INR", amountMinor: 200 },
      { currency: "USD", amountMinor: 30 },
    ]);
  });
});
