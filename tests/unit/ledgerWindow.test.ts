import { describe, expect, it } from "vitest";
import {
  ledgerStreams,
  ledgerWindow,
  LEDGER_PAGE_SIZE,
  ledgerBoundary,
} from "../../apps/web/src/common/ledgerQuery";

describe("ledger history windows", () => {
  it("starts at local midnight two calendar months ago and includes the whole of today", () => {
    expect(ledgerWindow(new Date(2027, 0, 21, 13, 42))).toEqual({
      since: new Date(2026, 10, 21).toISOString(),
      until: new Date(2027, 0, 22).toISOString(),
    });
  });

  it("keeps adjacent windows contiguous without accumulating month-end drift", () => {
    const now = new Date(2026, 3, 30);
    const previous = ledgerWindow(now, 1);
    expect(previous.until).toBe(ledgerWindow(now).since);
    expect(previous.since).toBe(new Date(2025, 11, 30).toISOString());
    expect(ledgerWindow(now, 2).until).toBe(previous.since);
  });

  it("holds older repayments until expenses have caught up and vice versa", () => {
    const newer = "2026-04-18T12:00:00Z";
    const older = "2026-03-18T12:00:00Z";
    expect(ledgerBoundary([undefined, newer])).toBe(newer);
    expect(ledgerBoundary([newer, older])).toBe(newer);
    expect(ledgerBoundary([older, undefined])).toBe(older);
    expect(ledgerBoundary([undefined, undefined])).toBe("");
  });

  it("clamps month ends, including leap years", () => {
    expect(ledgerWindow(new Date(2028, 3, 30)).since).toBe(
      new Date(2028, 1, 29).toISOString(),
    );
    expect(ledgerWindow(new Date(2027, 3, 30)).since).toBe(
      new Date(2027, 1, 28).toISOString(),
    );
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

  it("batches friend aliases on both sides for expenses and repayments", () => {
    const sources = ledgerStreams({
      kind: "friend",
      mine: ["me", "previous"],
      theirs: Array.from({ length: 16 }, (_, i) => "guest" + i),
    });
    expect(sources.every((s) => s.authorized)).toBe(true);
    expect(LEDGER_PAGE_SIZE).toBe(25);
    expect(sources.some((s) => s.scopeType === "standalone")).toBe(true);
    for (const name of ["expenses", "settlements"]) {
      const batches = sources.filter((s) => s.name === name && s.scopeIds);
      expect(batches.map((s) => s.scopeIds?.length)).toEqual([30, 2]);
    }
  });
});
