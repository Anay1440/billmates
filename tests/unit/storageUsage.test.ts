import { describe, expect, it } from "vitest";
import { accountFor, byteSize, choices, cutoff, newUsage, sumUsage, trimHistory } from "../../apps/web/src/common/storageUsage";
import { twoWeekWindow } from "../../apps/web/src/common/dateWindow";
import type { StoredEntry, StoredHistory } from "../../apps/web/src/offline/db";

const now = new Date(2026, 11, 31, 17);
const live = twoWeekWindow(now);
const old = twoWeekWindow(now, 1);
const expense = { expenseDate: live.since, description: "₹ café" } as StoredEntry["row"];
const payment = { settlementDate: new Date(Date.parse(live.since) - 1).toISOString() } as StoredEntry["row"];

describe("manage storage", () => {
  it("includes binary receipts in drafts and unfinished forms", () => {
    const data = { selectedFiles: [{ blob: new Blob(["receipt"]) }] };
    expect(byteSize(data)).toBe(Buffer.byteLength(JSON.stringify(data)) + 7);
  });

  it("includes today and keeps entries exactly on the local cutoff", () => {
    expect(cutoff(14, now)).toBe(live.since);
    for (const days of choices) expect(cutoff(days, now)).toBe(days ?
      new Date(2026, 11, 32 - days).toISOString() : null);
    const usage = newUsage();
    accountFor(usage, expense, 1);
    accountFor(usage, payment, 1);
    expect(sumUsage([usage], live.since)).toEqual({ bytes: byteSize(payment), expenses: 0, repayments: 1 });
    expect(sumUsage([usage]).bytes).toBe(Buffer.byteLength(JSON.stringify(expense)) + byteSize(payment));
    accountFor(usage, expense, -1);
    expect(sumUsage([usage]).expenses).toBe(0);
    accountFor(usage, payment, -1);
    expect(usage.days).toEqual({});
  });

  it("clips coverage including filters, preserves the checkpoint and requests a fresh lookahead", () => {
    const meta: StoredHistory = {
      uid: "test", key: "test", revision: "old", cursor: { seconds: 123, nanos: 0 },
      range: { since: old.since, until: live.until }, previous: [twoWeekWindow(now, 3)],
      extra: [twoWeekWindow(now, 5)], next: null,
    };
    const usage = newUsage();
    accountFor(usage, expense, 1);
    accountFor(usage, payment, 1);
    const trimmed = trimHistory(meta, usage, live.since)!;
    expect(trimmed).toMatchObject({ rowCount: 1, range: live, previous: [], extra: [], cursor: meta.cursor, needsLookAhead: true });
    expect(trimmed.revision).not.toBe(meta.revision);
    expect(sumUsage([trimmed.usage]).bytes).toBe(byteSize(expense));
    expect(trimHistory(meta, usage, live.until)).toBeUndefined();
  });
});
