import { expect, it, vi } from "vitest";
import { assertBalancedDeltas, computeSettlementDeltas, ledgerAudit } from "../../packages/core/src";
import { recoverCoverage } from "../../apps/web/src/common/historyStore";
import { canReuseCursor } from "../../apps/web/src/common/refreshHistory";
import { coalesce, retryHistory } from "../../apps/web/src/common/historySignal";

it("rejects balanced nets with incorrect bilateral effects and duplicate keys", () => {
  const d = computeSettlementDeltas({ fromPersonId: "a", toPersonId: "b", amountMinor: 42 });
  assertBalancedDeltas(d);
  expect(() => assertBalancedDeltas({ ...d, pairDeltas: [] })).toThrow();
  expect(() => assertBalancedDeltas({ ...d, netDeltas: [...d.netDeltas, ...d.netDeltas] })).toThrow();
});

it("detects mutually consistent but wrong projections across currencies at scale", () => {
  const audit = ledgerAudit(true);
  for (let i = 0; i < 10000; i++) {
    audit.expense({ currency: "INR", totalMinor: 10, splitMethod: "exact", pairAllocations: [],
      participants: [{ personId: "a", paidMinor: 10, shareMinor: 0 }, { personId: "b", paidMinor: 0, shareMinor: 10 }] });
  }
  audit.net("USD", "a", 100000);
  audit.net("USD", "b", -100000);
  audit.pair("USD", "a", "b", 100000);
  expect(audit.result()).toEqual({ projection: 0, nets: 4, pairs: 2 });
});

it("retains a pending refresh through contention and cancels on navigation", () => {
  vi.useFakeTimers();
  try {
    const run = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const wake = coalesce(run);
    for (let i = 0; i < 1000; i++) wake.schedule();
    vi.advanceTimersByTime(1000);
    expect(run).toHaveBeenCalledTimes(2);
    wake.schedule();
    wake.stop();
    vi.runAllTimers();
    expect(run).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});

it("retains only uncovered intervals on competing tab writes", () => {
  const data = { token: "same", range: { since: "04", until: "08" },
    previous: [], extra: [], cursor: { seconds: 5, nanos: 0 } };
  expect(recoverCoverage(data, data)).toBeUndefined();
  expect(recoverCoverage({ ...data, range: { since: "01", until: "08" } },
    { ...data, extra: [{ since: "02", until: "03" }] })?.windows)
    .toEqual([{ since: "01", until: "02" }, { since: "03", until: "04" }]);
  expect(recoverCoverage(data, { ...data, token: "different" })).toBeDefined();
});

it("only reuses complete, recent checkpoints for the same server token", () => {
  const cursor = { seconds: Math.floor(Date.now() / 1000), nanos: 0 };
  expect(canReuseCursor(cursor, "same", "same")).toBe(true);
  expect(canReuseCursor(cursor, "same", "changed")).toBe(false);
  expect(canReuseCursor(cursor)).toBe(false);
  expect(canReuseCursor({ ...cursor, id: "partial" }, "same", "same")).toBe(false);
  expect(canReuseCursor({ ...cursor, seconds: 0 }, "same", "same")).toBe(false);
});

it("retries transient failures and stops immediately on revocation", async () => {
  vi.useFakeTimers();
  try {
    const run = vi.fn().mockRejectedValueOnce({ code: "functions/unavailable" })
      .mockRejectedValue({ code: "permission-denied" });
    const check = expect(retryHistory(run, () => false)).rejects.toMatchObject({ code: "permission-denied" });
    await vi.runAllTimersAsync();
    await check;
    expect(run).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});
