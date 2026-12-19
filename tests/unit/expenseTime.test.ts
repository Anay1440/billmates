import { describe, expect, it } from "vitest";
import {
  displayExpenseTime,
  expenseTimestamp,
  localExpenseTime,
} from "../../apps/web/src/common/expenseTime";
describe("expense date and time", () => {
  it("round-trips local times on both sides of midnight", () => {
    for (const time of ["00:01", "23:59"]) {
      const local = "2026-12-19T" + time;
      const saved = expenseTimestamp(local)!;
      expect(saved).toBe(new Date(local).toISOString());
      expect(localExpenseTime(saved)).toBe(local);
      expect(displayExpenseTime(saved, true)).toBe("19 Dec 2026 · " + time);
    }
  });
  it("keeps exact timestamps on description-only edits and replay", () => {
    const original = "2026-12-19T00:03:22.123+05:30";
    expect(expenseTimestamp(localExpenseTime(original), original)).toBe(
      original,
    );
    expect(expenseTimestamp("2026-12-20T05:01", original)).toBe(
      new Date(2026, 11, 20, 5, 1).toISOString(),
    );
  });
  it("does not invent a time for date-only records or normalize invalid input", () => {
    expect(displayExpenseTime("2026-12-19", true)).toBe("19 Dec 2026");
    expect(expenseTimestamp("2026-02-30T22:00")).toBeNull();
    expect(expenseTimestamp("2026-12-19T24:31")).toBeNull();
  });
});
