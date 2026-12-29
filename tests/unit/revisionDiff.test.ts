import type { ExpenseRevision } from "../../packages/schemas/src";
import { describe, expect, it } from "vitest";
import { computeRevisionDiff } from "../../apps/web/src/utils/revisionDiff";

function baseRevision(overrides: Partial<ExpenseRevision> = {}): ExpenseRevision {
  return {
    revisionId: "rev_2",
    expenseId: "exp_1",
    version: 2,
    action: "edit",
    actorUid: "u1",
    actorName: "Asha",
    sourceChannel: "web",
    sourceLabel: "Web",
    createdAt: "2026-12-20T10:00:00.000Z",
    summary: "Edited by Asha via Web",
    after: {
      description: "Dinner",
      currency: "INR",
      totalMinor: 100000,
      splitMethod: "equal",
      category: "Food & Dining",
      tags: ["trip"],
      status: "active",
      expenseDate: "2026-12-20T00:00:00.000Z",
      participants: [
        { personId: "u1", displayName: "Asha", paidMinor: 100000, shareMinor: 50000 },
        { personId: "u2", displayName: "Dev", paidMinor: 0, shareMinor: 50000 },
      ],
    },
    ...overrides,
  };
}

describe("computeRevisionDiff", () => {
  it("reports initial fields and participants for a create revision", () => {
    const rev = baseRevision({ version: 1, action: "create", before: undefined });
    const diff = computeRevisionDiff(rev);
    expect(diff.isInitial).toBe(true);
    expect(diff.hasAnyChange).toBe(true);
    expect(diff.fields.map((f) => f.field)).toEqual([
      "Description",
      "Amount",
      "Date",
      "Split method",
      "Category",
      "Tags",
    ]);
    expect(diff.participants).toHaveLength(2);
    expect(diff.participants.every((p) => p.kind === "added")).toBe(true);
  });

  it("detects descriptive, date, category, tag, and split method edits", () => {
    const rev = baseRevision({
      before: {
        description: "Lunch",
        currency: "INR",
        totalMinor: 100000,
        splitMethod: "equal",
        category: "General",
        tags: ["old"],
        status: "active",
        expenseDate: "2026-12-19T00:00:00.000Z",
        participants: [
          { personId: "u1", displayName: "Asha", paidMinor: 100000, shareMinor: 50000 },
          { personId: "u2", displayName: "Dev", paidMinor: 0, shareMinor: 50000 },
        ],
      },
      after: {
        description: "Team Lunch",
        currency: "INR",
        totalMinor: 120000,
        splitMethod: "exact",
        category: "Food & Dining",
        tags: ["team", "goa"],
        status: "active",
        expenseDate: "2026-12-20T00:00:00.000Z",
        participants: [
          { personId: "u1", displayName: "Asha", paidMinor: 120000, shareMinor: 70000 },
          { personId: "u2", displayName: "Dev", paidMinor: 0, shareMinor: 50000 },
        ],
      },
    });
    const diff = computeRevisionDiff(rev);
    expect(diff.isInitial).toBe(false);
    expect(diff.changedLabels).toEqual([
      "Description",
      "Amount",
      "Date",
      "Split",
      "Category",
      "Tags",
      "Participants",
    ]);
    expect(diff.participants).toHaveLength(1);
    expect(diff.participants[0]?.personId).toBe("u1");
    expect(diff.participants[0]?.kind).toBe("changed");
  });

  it("detects currency changes and added/removed participants", () => {
    const rev = baseRevision({
      before: {
        description: "Hotel",
        currency: "INR",
        totalMinor: 100000,
        participants: [
          { personId: "u1", displayName: "Asha", paidMinor: 100000, shareMinor: 50000 },
          { personId: "u2", displayName: "Dev", paidMinor: 0, shareMinor: 50000 },
        ],
      },
      after: {
        description: "Hotel",
        currency: "USD",
        totalMinor: 10000,
        participants: [
          { personId: "u1", displayName: "Asha", paidMinor: 10000, shareMinor: 5000 },
          { personId: "u3", displayName: "Priya", paidMinor: 0, shareMinor: 5000 },
        ],
      },
    });
    const diff = computeRevisionDiff(rev);
    expect(diff.fields.find((f) => f.field === "Amount & currency")).toBeTruthy();
    expect(diff.participants.find((p) => p.personId === "u2")?.kind).toBe("removed");
    expect(diff.participants.find((p) => p.personId === "u3")?.kind).toBe("added");
    expect(diff.participants.find((p) => p.personId === "u1")?.kind).toBe("changed");
  });

  it("detects itemized line and adjustment changes", () => {
    const rev = baseRevision({
      before: {
        description: "Feast",
        currency: "INR",
        totalMinor: 60000,
        splitMethod: "itemized",
        splitDetails: {
          items: [
            { description: "Pizza", amountMinor: 40000, participantIds: ["u1", "u2"] },
            { description: "Drinks", amountMinor: 20000, participantIds: ["u1"] },
          ],
          discountMinor: 0,
          taxMinor: 0,
          tipMinor: 0,
        },
        participants: [
          { personId: "u1", displayName: "Asha", paidMinor: 60000, shareMinor: 40000 },
          { personId: "u2", displayName: "Dev", paidMinor: 0, shareMinor: 20000 },
        ],
      },
      after: {
        description: "Feast",
        currency: "INR",
        totalMinor: 71000,
        splitMethod: "itemized",
        splitDetails: {
          items: [
            { description: "Pizza", amountMinor: 45000, participantIds: ["u1", "u2"] },
            { description: "Dessert", amountMinor: 20000, participantIds: ["u2"] },
          ],
          discountMinor: 0,
          taxMinor: 6000,
          tipMinor: 0,
        },
        participants: [
          { personId: "u1", displayName: "Asha", paidMinor: 71000, shareMinor: 25500 },
          { personId: "u2", displayName: "Dev", paidMinor: 0, shareMinor: 45500 },
        ],
      },
    });
    const diff = computeRevisionDiff(rev);
    expect(diff.changedLabels).toContain("Tax");
    expect(diff.changedLabels).toContain("Items");
    expect(diff.items.find((i) => i.description === "Pizza")?.kind).toBe("changed");
    expect(diff.items.find((i) => i.description === "Drinks")?.kind).toBe("removed");
    expect(diff.items.find((i) => i.description === "Dessert")?.kind).toBe("added");
  });

  it("handles delete revisions and flags reversed balances", () => {
    const rev = baseRevision({
      action: "delete",
      summary: "Deleted by Asha via Web",
      before: {
        description: "Dinner",
        currency: "INR",
        totalMinor: 100000,
        status: "active",
        participants: [
          { personId: "u1", displayName: "Asha", paidMinor: 100000, shareMinor: 50000 },
          { personId: "u2", displayName: "Dev", paidMinor: 0, shareMinor: 50000 },
        ],
      },
      after: {
        description: "Dinner",
        currency: "INR",
        totalMinor: 0,
        status: "deleted",
        participants: [
          { personId: "u1", displayName: "Asha", paidMinor: 0, shareMinor: 0 },
          { personId: "u2", displayName: "Dev", paidMinor: 0, shareMinor: 0 },
        ],
      },
    });
    const diff = computeRevisionDiff(rev);
    expect(diff.isDelete).toBe(true);
    expect(diff.participants).toHaveLength(2);
    expect(diff.participants.every((p) => p.kind === "removed")).toBe(true);
  });

  it("returns hasAnyChange false when snapshots match", () => {
    const snap = {
      description: "Dinner",
      currency: "INR" as const,
      totalMinor: 100000,
      participants: [{ personId: "u1", displayName: "Asha", paidMinor: 100000, shareMinor: 100000 }],
    };
    const diff = computeRevisionDiff(baseRevision({ before: snap, after: snap }));
    expect(diff.hasAnyChange).toBe(false);
    expect(diff.changedLabels).toEqual([]);
  });
});
