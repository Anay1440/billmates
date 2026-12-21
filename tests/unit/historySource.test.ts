import { notifyLedgerCreate, onLedgerCreate } from "../../apps/web/src/common/localLedgerWrites";
import { expect, it, vi } from "vitest";
import { refreshHistory } from "../../apps/web/src/common/refreshHistory";
import { historySource, mergeRecent } from "../../apps/web/src/common/historySource";
import { settlementSchema } from "../../packages/schemas/src";

const { read, page } = vi.hoisted(() => ({ read: vi.fn(), page: vi.fn() }));
vi.mock("../../apps/web/src/firebase", () => ({ getServices: () => ({ db: {} }) }));
vi.mock("../../apps/web/src/common/authHelpers", () => ({ callBackend: page }));
vi.mock("firebase/firestore", () => ({
  collection: () => ({}),
  doc: (_db: unknown, name: string, id: string) => name + "/" + id,
  getDocFromServer: read,
}));

const range = { since: "2026-01-01", until: "2026-02-01" };
const cursor = { seconds: 100, nanos: 0 };
const change = (id: string, date: string | null = range.since) => ({ id, date, collection: "settlements" as const });
const row = (settlementId: string) => settlementSchema.parse({
  settlementId, scopeType: "group", scopeId: "trip", groupId: "trip", groupName: "Trip",
  fromPersonId: "a", fromName: "Alex", toPersonId: "b", toName: "Sam", currency: "INR",
  amountMinor: 100, status: "active", note: null, authorizedUids: ["a", "b"],
  sourceChannel: "web", sourceLabel: "Web", createdBy: "a", createdByName: "Alex",
  settlementDate: range.since, createdAt: range.since, updatedAt: range.since,
});
const source = () => historySource("a", { kind: "group", active: true, gid: "trip" }, () => false);

it("does no row reads on an unchanged ledger, even with thousands of saved rows", async () => {
  read.mockClear();
  page.mockResolvedValueOnce({ cursor, more: false, changes: [] });
  const ledger = source();
  const rows = Array(5000).fill(row("old"));
  const feed = await ledger.changes(cursor);
  expect(await ledger.reconcile(rows, [range], feed.latest)).toBe(rows);
  expect(read).not.toHaveBeenCalled();
});

it("deduplicates across pages and evicts moved or revoked rows without reading them", async () => {
  read.mockClear();
  const ledger = source();
  page.mockResolvedValueOnce({ cursor, more: true, changes: [change("edited"), change("moved")] });
  page.mockResolvedValueOnce({ cursor, more: false, changes: [
    change("edited"), change("moved", range.until), change("revoked", null), change("backdated"),
  ] });
  const feed = await ledger.changes(cursor);
  const edited = { ...row("edited"), note: "Corrected", version: 2 };
  read.mockResolvedValueOnce({ exists: () => true, data: () => edited });
  read.mockResolvedValueOnce({ exists: () => true, data: () => row("backdated") });
  const rows = await ledger.reconcile([row("edited"), row("moved"), row("revoked")], [range], feed.latest);
  expect(rows).toEqual([edited, row("backdated")]);
  expect(read).toHaveBeenCalledTimes(2);
});

it("retains the old snapshot on a transient failure and removes inaccessible records", async () => {
  const ledger = source();
  const rows = [row("old")];
  const delta = new Map([["settlements/old", change("old")]]);
  read.mockRejectedValueOnce({ code: "unavailable" });
  await expect(ledger.reconcile(rows, [range], delta)).rejects.toMatchObject({ code: "unavailable" });
  expect(rows).toHaveLength(1);
  read.mockRejectedValueOnce({ code: "permission-denied" });
  expect(await ledger.reconcile(rows, [range], delta)).toEqual([]);
});

it("sends confirmed creates only to the creator’s open ledger", () => {
  const mine = vi.fn();
  const other = vi.fn();
  const stop = onLedgerCreate("a", mine);
  const stopOther = onLedgerCreate("b", other);
  notifyLedgerCreate(row("new"));
  stop();
  notifyLedgerCreate(row("later"));
  stopOther();
  expect(mine).toHaveBeenCalledTimes(1);
  expect(other).not.toHaveBeenCalled();
});

it("keeps a newer historical move through a delayed live removal", () => {
  const moved = { ...row("moved"), settlementDate: "2025-01-01", version: 2 };
  const first = mergeRecent([moved], [{ ...row("moved"), version: 1 }], range);
  expect(mergeRecent(first, [], range)).toEqual([moved]);
});

it("expires years of saved coverage without downloading it in the background", async () => {
  const fetchRange = vi.fn();
  const next = { date: "2020-01-01", key: "settlements/old" };
  const result = await refreshHistory({ source: { ...source(), fetchRange, lookAhead: async () => next },
    rows: [row("old")], range: { ...range, since: "2019-01-01" }, live: range,
    previous: [], extra: [], restore: null, isClosed: () => false, next: null,
    feed: { reset: true, latest: new Map() } });
  expect(result).toMatchObject({ limited: true, range, next, rows: [] });
  expect(fetchRange).not.toHaveBeenCalled();
});
