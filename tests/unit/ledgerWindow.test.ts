import { joinHistory, uncovered } from "../../apps/web/src/common/historyCoverage";
import { olderWindow } from "../../apps/web/src/common/historySource";
import { describe, expect, it } from "vitest";
import {
  computeDateFilterPlan,
  formatLoadedRange,
  HISTORY_WINDOW_DAYS,
  loadedDateRange,
  subtractWindow,
  twoWeekWindow,
} from "../../apps/web/src/common/dateWindow";
import {
  LEDGER_PAGE_SIZE,
  ledgerStreams,
  ledgerWindow,
} from "../../apps/web/src/common/ledgerQuery";

describe("two-week history windows", () => {
  it("covers the previous 14 days through the end of today", () => {
    const now = new Date(2026, 11, 21, 13, 42);
    expect(HISTORY_WINDOW_DAYS).toBe(14);
    expect(twoWeekWindow(now)).toEqual({
      since: new Date(2026, 11, 8).toISOString(),
      until: new Date(2026, 11, 22).toISOString(),
    });
    expect(ledgerWindow(now)).toEqual(twoWeekWindow(now));
    expect(formatLoadedRange(twoWeekWindow(now))).toBe("8 Dec 2026 – 21 Dec 2026");
  });

  it("keeps adjacent two-week windows strictly contiguous across months and years", () => {
    const now = new Date(2027, 0, 10);
    const p0 = twoWeekWindow(now, 0);
    const p1 = twoWeekWindow(now, 1);
    const p2 = twoWeekWindow(now, 2);
    expect(p1.until).toBe(p0.since);
    expect(p2.until).toBe(p1.since);
    expect(loadedDateRange(now, 2)).toEqual({
      since: p2.since,
      until: p0.until,
    });
    expect(formatLoadedRange(loadedDateRange(now, 1))).toBe(
      "14 Dec 2026 – 10 Jan 2027",
    );
  });

  it("subtracts covered windows accurately", () => {
    const covered = {
      since: new Date(2026, 11, 8).toISOString(),
      until: new Date(2026, 11, 22).toISOString(),
    };
    const before = {
      since: new Date(2026, 8, 1).toISOString(),
      until: new Date(2026, 8, 15).toISOString(),
    };
    expect(subtractWindow(before, covered)).toEqual([before]);
    expect(subtractWindow(covered, covered)).toEqual([]);
    const spanning = {
      since: new Date(2026, 11, 1).toISOString(),
      until: new Date(2026, 11, 25).toISOString(),
    };
    expect(subtractWindow(spanning, covered)).toEqual([
      {
        since: new Date(2026, 11, 1).toISOString(),
        until: covered.since,
      },
      {
        since: covered.until,
        until: new Date(2026, 11, 25).toISOString(),
      },
    ]);
  });

  it("plans automatic date-filter fetches only for uncovered ranges", () => {
    const loaded = loadedDateRange(new Date(2026, 11, 21), 0);

    // Already inside loaded range: zero server reads needed.
    expect(computeDateFilterPlan("2026-12-10", "2026-12-15", loaded)).toEqual({
      displayRange: {
        since: new Date(2026, 11, 10).toISOString(),
        until: new Date(2026, 11, 16).toISOString(),
      },
      bounded: true,
      empty: false,
      missingRanges: [],
    });

    // Distant range outside loaded history: fetches exact requested range.
    const distant = computeDateFilterPlan("2026-09-01", "2026-09-15", loaded);
    expect(distant?.bounded).toBe(true);
    expect(distant?.empty).toBe(false);
    expect(distant?.missingRanges).toEqual([
      {
        since: new Date(2026, 8, 1).toISOString(),
        until: new Date(2026, 8, 16).toISOString(),
      },
    ]);

    // Only dateFrom earlier than loaded: fetches only the uncovered gap.
    const fromOnly = computeDateFilterPlan("2026-12-01", "", loaded);
    expect(fromOnly?.bounded).toBe(true);
    expect(fromOnly?.missingRanges).toEqual([
      {
        since: new Date(2026, 11, 1).toISOString(),
        until: loaded.since,
      },
    ]);

    // Only dateTo: anchors 2-week paging to dateTo and allows loading more.
    const toOnly0 = computeDateFilterPlan("", "2026-09-15", loaded, 0);
    expect(toOnly0?.bounded).toBe(false);
    expect(formatLoadedRange(toOnly0!.displayRange)).toBe(
      "2 Sep 2026 – 15 Sep 2026",
    );
    const toOnly1 = computeDateFilterPlan("", "2026-09-15", loaded, 1);
    expect(formatLoadedRange(toOnly1!.displayRange)).toBe(
      "19 Aug 2026 – 15 Sep 2026",
    );

    // Inverted range: empty without querying Firestore.
    expect(computeDateFilterPlan("2026-12-15", "2026-12-10", loaded)?.empty).toBe(
      true,
    );
    expect(computeDateFilterPlan("", "", loaded)).toBeNull();
  });

  it("keeps former group members scoped and personal history expense-only", () => {
    const streams = ledgerStreams({
      kind: "group",
      gid: "trip",
      active: false,
    });
    expect(streams.map((s) => s.name)).toEqual(["expenses", "settlements"]);
    expect(streams.every((s) => s.authorized)).toBe(true);
    expect(ledgerStreams({ kind: "personal", gid: "personal_me" })).toEqual([
      { name: "expenses", authorized: true, scopeType: "personal" },
    ]);
  });

  it("batches repayment aliases without reading pair expenses twice", () => {
    const sources = ledgerStreams({
      kind: "friend",
      mine: ["me", "previous"],
      theirs: Array.from({ length: 16 }, (_, i) => "guest" + i),
    });
    expect(sources.every((s) => s.authorized)).toBe(true);
    expect(LEDGER_PAGE_SIZE).toBe(25);
    expect(sources.some((s) => s.scopeType === "standalone")).toBe(true);
    expect(sources.filter(s => s.name === "expenses")).toHaveLength(1);
    const batches = sources.filter(s => s.name === "settlements");
    expect(batches.map(s => s.scopeIds?.length)).toEqual([30, 2]);
  });
});

it("jumps empty fortnights without skipping the next record or boundary ties", () => {
  const now = new Date(2026, 11, 21);
  const start = ledgerWindow(now).since;
  expect(olderWindow(start, ledgerWindow(now, 3).since)).toEqual({
    since: ledgerWindow(now, 3).since, until: start,
  });
  expect(olderWindow(start, new Date(Date.parse(start) - 1).toISOString()).since)
    .toEqual(ledgerWindow(now, 1).since);
});

it("keeps old saved windows across a long absence without fetching the intervening months", async () => {
  const now = new Date(2026, 11, 21);
  const current = ledgerWindow(now);
  const saved = ledgerWindow(now, 12);
  const next = { date: ledgerWindow(now, 2).since, key: "expenses/new" };
  const split = await joinHistory(current, [saved], async () => next);
  expect(split).toEqual({ range: current, previous: [saved], next });
  const joined = await joinHistory(current, [saved], async until =>
    until === current.since ? { key: "expenses/old", date: saved.since } : null);
  expect(joined).toEqual({
    range: { since: saved.since, until: current.until }, previous: [], next: null,
  });
  expect(uncovered(joined.range, [current, saved])).toEqual([{ since: saved.until, until: current.since }]);
});
