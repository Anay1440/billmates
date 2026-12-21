import { expenseSchema, settlementSchema, type LedgerCursor, type LedgerSyncInput, type LedgerSyncPage } from "@billmates/schemas";
import { collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, type QueryDocumentSnapshot } from "firebase/firestore";
import { differenceInCalendarDays } from "date-fns";
import { getServices } from "../firebase";
import { expenseInvolvesPair, friendPairScopeIds } from "../utils/friendFilter";
import { callBackend } from "./authHelpers";
import { HISTORY_WINDOW_DAYS, twoWeekWindow, type DateWindow } from "./dateWindow";
import { drainQueryPages } from "./drainQueryPages";
import { rowDate, rowKey, type Row } from "./historyStore";
import { LEDGER_PAGE_SIZE, ledgerQuery, ledgerStreams, type LedgerTarget } from "./ledgerQuery";
import { applyLiveWindowSnapshot, createLiveWindowState, dedupeRecords } from "./liveWindowSync";

export function olderWindow(since: string, next: string): DateWindow {
  const days = Math.max(1, differenceInCalendarDays(new Date(since), new Date(next)));
  const anchor = new Date(Date.parse(since) - 1);
  return { since: twoWeekWindow(anchor, Math.floor((days - 1) / HISTORY_WINDOW_DAYS)).since, until: since };
}

export function inRange(date: string, range: DateWindow) {
  return date >= range.since && date < range.until;
}

// A lagging recent snapshot must not overwrite a newer move to an older
// date. Otherwise its eventual removal would also erase the historical copy.
export function mergeRecent(rows: Row[], current: Row[], live: DateWindow) {
  const map = new Map(rows.filter(row => !inRange(rowDate(row), live)).map(row => [rowKey(row), row]));
  for (const row of current) {
    const key = rowKey(row);
    if ((map.get(key)?.version ?? 0) <= (row.version ?? 0)) map.set(key, row);
  }
  return [...map.values()];
}

export function historySource(uid: string, target: LedgerTarget, closed: () => boolean) {
  const { db } = getServices();
  const mine = new Set(target.kind === "friend" ? target.mine : []);
  const theirs = new Set(target.kind === "friend" ? target.theirs : []);
  const pairs = new Set(friendPairScopeIds([...mine], [...theirs]));
  function matches(row: Row) {
    if (target.kind === "group") return row.groupId === target.gid &&
      (target.active || row.authorizedUids.includes(uid));
    if (!row.authorizedUids.includes(uid)) return false;
    if (target.kind === "personal") return row.scopeType === "personal";
    if (row.scopeType !== "standalone") return false;
    return "expenseId" in row ? expenseInvolvesPair(row, mine, theirs) : pairs.has(row.scopeId);
  }
  const streams = ledgerStreams(target).map(stream => {
    const source = collection(db, stream.name);
    const schema = stream.name === "expenses" ? expenseSchema : settlementSchema;
    const build = (range: DateWindow, cursor?: QueryDocumentSnapshot | null, size?: number) =>
      ledgerQuery(source, uid, stream, range, cursor, size);
    const parseDocs = (docs: QueryDocumentSnapshot[]) =>
      docs.flatMap(d => {
        const row = schema.safeParse(d.data()).data;
        return row && matches(row) ? [row] : [];
      });
    return { name: stream.name, build, parseDocs, state: createLiveWindowState<Row>() };
  });

  function listen(range: DateWindow, update: (rows: Row[], truncated: boolean) => void, error: (e?: unknown) => void) {
    let truncated = false;
    const stops = streams.map(({ build, parseDocs, state }) =>
      onSnapshot(build(range), { includeMetadataChanges: true }, snapshot => {
        if (closed() || snapshot.metadata.fromCache) return;
        applyLiveWindowSnapshot({
          snapshot, state, pageSize: LEDGER_PAGE_SIZE, idOf: row => "expenseId" in row ? row.expenseId : row.settlementId, parseDocs,
          buildDrainQuery: cursor => build(range, cursor),
          isClosed: closed, onTruncated: () => { truncated = true; },
          onError: error,
          onUpdate: () => {
            if (!streams.every(s => s.state.ready)) return;
            update(dedupeRecords(streams.flatMap(s => [...s.state.overflow, ...s.state.live]), rowKey), truncated);
          },
        });
      }, error));
    return () => stops.forEach(stop => stop());
  }

  // A user-selected filter may span years. Continue past the safety cap
  // only for an explicit older window or to rebuild a previously saved range.
  async function fetchRange(range: DateWindow, cancelled = closed, complete = false) {
    const pages = await Promise.all(streams.map(async ({ build, parseDocs }) => {
      const rows: Row[] = [];
      let cursor: QueryDocumentSnapshot | null = null;
      while (!cancelled()) {
        const page = await drainQueryPages(after => build(range, after), LEDGER_PAGE_SIZE, cursor, cancelled);
        rows.push(...parseDocs(page.docs));
        if (!page.truncated || !complete) return { rows, truncated: page.truncated };
        cursor = page.docs.at(-1)!;
      }
      return { rows, truncated: false };
    }));
    return { rows: dedupeRecords(pages.flatMap(p => p.rows), rowKey), truncated: pages.some(p => p.truncated) };
  }

  async function lookAhead(until: string) {
    const dates = await Promise.all(streams.map(async ({ build }) => {
      const result = await getDocsFromServer(build({ since: "", until }, null, 1));
      const first = result.docs[0];
      if (!first) return null;
      const row = first.data();
      const date: string = row.expenseDate ?? row.settlementDate;
      return { date, key: first.ref.path };
    }));
    return dates.filter(item => item !== null).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
  }

  async function changes(cursor: LedgerCursor | null) {
    const latest = new Map<string, LedgerSyncPage["changes"][number]>();
    while (!closed()) {
      const page: LedgerSyncPage = await callBackend<LedgerSyncInput, LedgerSyncPage>("syncLedgerHistory", {
        kind: target.kind, cursor,
        ...(target.kind === "group" ? { groupId: target.gid, active: target.active } : {}),
      });
      for (const change of page.changes) latest.set(change.collection + "/" + change.id, change);
      if (page.reset) latest.clear();
      if (!page.more) return { ...page, latest };
      cursor = page.cursor;
    }
    throw new Error("Closed ledger");
  }

  async function reconcile(rows: Row[], ranges: DateWindow[], latest: Awaited<ReturnType<typeof changes>>["latest"]) {
    if (!latest.size) return rows;
    const map = new Map(rows.map(row => [rowKey(row), row]));
    const pending = [...latest.entries()];
    for (let i = 0; i < pending.length && !closed(); i += 10) {
      await Promise.all(pending.slice(i, i + 10).map(async ([key, change]) => {
        map.delete(key);
        if (!change.date || !ranges.some(r => inRange(change.date!, r))) return;
        try {
          const snapshot = await getDocFromServer(doc(db, change.collection, change.id));
          if (!snapshot.exists()) return;
          const schema = change.collection === "expenses" ? expenseSchema : settlementSchema;
          const row = schema.parse(snapshot.data());
          if (matches(row) && ranges.some(r => inRange(rowDate(row), r))) map.set(key, row);
        } catch (error) {
          if ((error as { code?: string }).code !== "permission-denied") throw error;
        }
      }));
    }
    return [...map.values()];
  }
  // Only the first page is live. On foreground refresh, repair entries
  // behind that page as well, without resubscribing to the whole window.
  async function refreshOverflow(range: DateWindow, latest: Awaited<ReturnType<typeof changes>>["latest"]) {
    for (const { state, name } of streams) {
      if (state.liveIds.length < LEDGER_PAGE_SIZE && !state.overflow.length) continue;
      const delta = new Map([...latest].filter(([, change]) =>
        change.collection === name && !state.liveIds.includes(change.id)));
      state.overflow = await reconcile(state.overflow, [range], delta);
    }
    return dedupeRecords(streams.flatMap(s => [...s.state.overflow, ...s.state.live]), rowKey);
  }
  return { listen, fetchRange, lookAhead, changes, reconcile, matches, refreshOverflow };
}
