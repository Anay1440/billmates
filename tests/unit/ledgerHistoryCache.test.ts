import { afterEach, describe, expect, it } from "vitest";
import {
  clearCachedHistory,
  getCachedHistory,
  setCachedHistory,
} from "../../apps/web/src/common/ledgerHistoryCache";

describe("ledgerHistoryCache", () => {
  afterEach(() => {
    clearCachedHistory();
  });

  it("restores loaded periods per user and scope on the same local day", () => {
    const today = new Date(2026, 11, 21, 10, 0);
    setCachedHistory("u1", "group:g1", {
      anchor: today,
      periods: 3,
      truncated: false,
      streams: {
        "0": { live: ["e1"], overflow: [], older: ["e2", "e3"] },
      },
    });
    expect(getCachedHistory("u1", "group:g1", new Date(2026, 11, 21, 23, 59))).toMatchObject({
      periods: 3,
      streams: { "0": { live: ["e1"], overflow: [], older: ["e2", "e3"] } },
    });
    expect(getCachedHistory("u2", "group:g1", today)).toBeNull();
    expect(getCachedHistory("u1", "group:g2", today)).toBeNull();
  });

  it("invalidates entries when the local day changes and clears by user", () => {
    const day1 = new Date(2026, 11, 21, 23, 0);
    const day2 = new Date(2026, 11, 22, 0, 5);
    setCachedHistory("u1", "group:g1", {
      anchor: day1,
      periods: 2,
      truncated: false,
      streams: { "0": { live: [], overflow: [], older: ["old"] } },
    });
    setCachedHistory("u2", "group:g1", {
      anchor: day1,
      periods: 1,
      truncated: false,
      streams: { "0": { live: [], overflow: [], older: ["other"] } },
    });
    expect(getCachedHistory("u1", "group:g1", day2)).toBeNull();
    clearCachedHistory("u2");
    expect(getCachedHistory("u2", "group:g1", day1)).toBeNull();
  });

  it("evicts oldest entries past the cache limit", () => {
    const today = new Date(2026, 11, 21, 10, 0);
    for (let i = 0; i < 25; i++) {
      setCachedHistory("u1", `group:${i}`, {
        anchor: today,
        periods: i,
        truncated: false,
        streams: {},
      });
    }
    expect(getCachedHistory("u1", "group:0", today)).toBeNull();
    expect(getCachedHistory("u1", "group:24", today)?.periods).toBe(24);
  });
});
