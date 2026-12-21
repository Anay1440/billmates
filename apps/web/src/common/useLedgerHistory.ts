import type { ExpenseRecord, LedgerCursor, SettlementRecord } from "@billmates/schemas";
import { useEffect, useRef, useState } from "react";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";
import { subtractWindow, twoWeekWindow, type DateWindow } from "./dateWindow";
import { createFilterFetchState, loadMoreDateFilterPeriod, runDateFilterFetch } from "./ledgerFilterFetch";
import type { LedgerTarget } from "./ledgerQuery";
import { dedupeRecords } from "./liveWindowSync";
import { onLedgerCreate } from "./localLedgerWrites";
import { joinHistory, uncovered, type NextEntry } from "./historyCoverage";
import { historyStore, rowDate, rowKey, type Row } from "./historyStore";
import { historySource, inRange, olderWindow } from "./historySource";

export interface LedgerDateFilter {
  dateFrom: string;
  dateTo: string;
}

const empty = {
  expenses: [] as ExpenseRecord[], settlements: [] as SettlementRecord[],
  loading: true, loadingMore: false, loadError: false,
  period: null as DateWindow | null, canLoadMore: true,
  truncated: false, offlineFilterGap: false, isDateFiltered: false,
  cacheError: false, refreshingHistory: false, hasEarlierRanges: false,
};

export function useLedgerHistory(uid: string, target: LedgerTarget | null, dateFilter?: LedgerDateFilter) {
  const { isOnline, syncNow } = useOffline();
  const targetKey = JSON.stringify(target);
  const dateFrom = dateFilter?.dateFrom ?? "";
  const dateTo = dateFilter?.dateTo ?? "";
  const key = JSON.stringify([uid, targetKey]);
  const [snapshot, setView] = useState({ ...empty, key });
  const view = key === snapshot.key ? snapshot : empty;
  const [attempt, retry] = useState(0);
  const filterRef = useRef({ dateFrom, dateTo });
  filterRef.current = { dateFrom, dateTo };
  const actions = useRef<{
    load: () => Promise<void>;
    replace: (row: Row) => void;
    apply: () => void;
  } | null>(null);

  useEffect(() => {
    const ledger: LedgerTarget | null = JSON.parse(targetKey);
    if (!ledger) {
      setView({ ...empty, key });
      return;
    }
    let closed = false;
    let failed = false;
    const isClosed = () => closed || failed;
    const store = historyStore(uid, targetKey);
    const source = historySource(uid, ledger, isClosed);
    const live = twoWeekWindow(new Date());
    const filter = createFilterFetchState<Row>();
    let range = live;
    let extra: DateWindow[] = [];
    let rows: Row[] = [];
    let cursor: LedgerCursor | null = null;
    let next: NextEntry | null | undefined;
    let previous: DateWindow[] = [];
    let current: Row[] | undefined;
    let stop: (() => void) | undefined;
    let hydrated = false;
    let ready = false;
    let refreshing = isOnline;
    let cacheError = false;
    let busy = false;
    let truncated = false;

    function publish() {
      if (closed) return;
      const filtered = !!(filterRef.current.dateFrom || filterRef.current.dateTo);
      const period = filtered && filter.displayRange ? filter.displayRange : range;
      const visible = rows.filter(row => inRange(rowDate(row), period) ||
        (!filtered && previous.some(r => inRange(rowDate(row), r))));
      const entries = filtered ? dedupeRecords([...filter.rows, ...visible], rowKey) : visible;
      setView({
        key, hasEarlierRanges: !filtered && !!previous.length, expenses: entries.filter(row => "expenseId" in row),
        settlements: entries.filter(row => "settlementId" in row),
        loading: !failed && ((!hydrated && !ready && isOnline) || (filter.busy && !filter.loaded)),
        loadingMore: busy || filter.busy,
        loadError: failed || filter.failed,
        period, canLoadMore: filtered ? filter.canLoadMore : next !== null && (next !== undefined || !isOnline),
        truncated: truncated || filter.truncated, offlineFilterGap: filter.offlineGap,
        isDateFiltered: filtered, cacheError, refreshingHistory: isOnline && !failed && (refreshing || !ready) && hydrated,
      });
    }

    function save() {
      if (closed || refreshing || !ready || !cursor || next === undefined || truncated || failed) return;
      return store.save({ range, previous, extra, cursor, next }, rows).catch(() => {
        cacheError = true;
        publish();
      });
    }

    function fail(error?: unknown) {
      if (closed) return;
      failed = true;
      refreshing = false;
      if (String((error as { code?: string })?.code).endsWith("permission-denied")) {
        stop?.();
        current = undefined;
        rows = [];
        filter.rows = [];
        void store.clear().catch(() => undefined);
      }
      publish();
    }

    async function fetchRange(window: DateWindow, cancelled: () => boolean, complete = false) {
      const missing = uncovered(window, [...previous, ...extra]);
      const result = rows.filter(row => inRange(rowDate(row), window));
      for (const part of missing) {
        const page = await source.fetchRange(part, cancelled, complete);
        if (cancelled()) break;
        result.push(...page.rows);
        if (page.truncated) return { rows: result, truncated: true };
        rows = dedupeRecords([...rows, ...page.rows], rowKey);
        extra = [...extra, part];
        if (!busy) save();
      }
      return { rows: result, truncated: false };
    }
    const options = () => ({
      state: filter, ...filterRef.current, online: isOnline && !refreshing,
      normalRange: range, idOf: rowKey, isClosed, fetchRange, onPublish: publish,
    });
    const apply = () => {
      runDateFilterFetch(options());
      if (filter.displayRange && filter.offlineGap) {
        const missing = uncovered(filter.displayRange, [range, ...previous, ...extra]);
        filter.offlineGap = missing.length > 0 && !refreshing;
        publish();
      }
    };

    async function start(target: LedgerTarget) {
      const saved = await store.read().catch(() => store.read()).catch(() => {
        cacheError = true;
        return undefined;
      });
      if (closed) return;
      if (saved) {
        ({ range, previous, extra, cursor, next } = saved.meta);
        rows = saved.rows;
        hydrated = true;
      } else if (target.kind !== "friend") {
        const snapshots = await Promise.all(["expenses", "settlements"].map(name =>
          loadUserSnapshot<Row[]>(uid, "group_" + name + "_" + target.gid).catch(() => null)));
        if (closed) return;
        rows = snapshots.flatMap(s => s?.data ?? []).filter(row =>
          source.matches(row) && inRange(rowDate(row), live) &&
          (target.kind !== "group" || target.active || row.authorizedUids.includes(uid)));
        hydrated = rows.length > 0;
      }
      apply();
      if (!isOnline) return;

      // Start recent reads independently so a slow catch-up never blocks quick entry.
      stop = source.listen(live, (latest, partial) => {
        current = latest;
        ready = true;
        truncated = partial;
        mergeLive();
        save();
        publish();
      }, fail);
      await refresh();
    }

    function mergeLive() {
      if (!current) return;
      rows = dedupeRecords([...rows.filter(row => !inRange(rowDate(row), live)), ...current], rowKey);
    }

    async function refresh(foreground = false) {
      refreshing = true;
      await syncNow().catch(() => undefined);
      if (closed) return;
      const feed = await source.changes(cursor);
      if (isClosed()) return;
      const boundary = range.until < live.since ? range.until : live.since;
      const old = { since: range.since, until: boundary };
      const covered = [old, ...previous, ...extra].filter(r => r.since < r.until);
      if (feed.reset) {
        const restored = rows.filter(row => inRange(rowDate(row), live));
        for (const part of covered) {
          restored.push(...(await source.fetchRange(part, isClosed, true)).rows);
          if (closed) return;
        }
        rows = restored;
      } else {
        rows = await source.reconcile(rows, covered, feed.latest);
        if (foreground && ready && feed.latest.size) current = await source.refreshOverflow(live, feed.latest);
      }
      if (isClosed()) return;
      const gap = range.until < live.since;
      if (gap) previous = [range, ...previous];
      range = gap ? live : { since: range.since < live.since ? range.since : live.since, until: live.until };
      if (gap || feed.reset || next === undefined || (next && feed.latest.has(next.key)) ||
          [...feed.latest.values()].some(c => !c.date || c.date < range.since)) {
        ({ range, previous, next } = await joinHistory(range, previous, source.lookAhead));
      }
      extra = extra.flatMap(r => subtractWindow(r, range));
      if (isClosed()) return;
      cursor = feed.cursor;
      refreshing = false;
      mergeLive();
      save();
      filter.rows = [];
      apply();
    }

    actions.current = {
      apply,
      async load() {
        if (failed) return retry(n => n + 1);
        if (busy || filter.busy || !isOnline || refreshing || !ready) return;
        if (filter.displayRange) {
          if (filter.failed) return apply();
          return loadMoreDateFilterPeriod(options());
        }
        if (!next) return;
        busy = true;
        publish();
        try {
          const window = olderWindow(range.since, next.date);
          await fetchRange(window, isClosed, true);
          if (isClosed()) return;
          ({ range, previous, next } = await joinHistory(
            { ...range, since: window.since }, previous, source.lookAhead,
          ));
          extra = extra.flatMap(r => subtractWindow(r, range));
          await save();
        } catch (error) {
          fail(error);
        } finally {
          busy = false;
          publish();
        }
      },
      replace(row) {
        const keep = (item: Row) => rowKey(item) !== rowKey(row);
        rows = rows.filter(keep);
        filter.rows = filter.rows.filter(keep);
        if (source.matches(row)) {
          if ([range, ...previous, ...extra].some(r => inRange(rowDate(row), r))) rows.push(row);
          if (rowDate(row) < range.since && (!next || rowDate(row) > next.date))
            next = { date: rowDate(row), key: rowKey(row) };
        }
        save();
        publish();
      },
    };
    const unsubscribe = onLedgerCreate(uid, row => {
      if (!isClosed() && source.matches(row) && rowDate(row) < live.since)
        actions.current?.replace(row);
    });
    void start(ledger).catch(fail);
    const resume = () => {
      if (document.visibilityState !== "visible" || !isOnline || busy || refreshing || filter.busy) return;
      if (failed || twoWeekWindow(new Date()).since !== live.since) retry(n => n + 1);
      else void refresh(true).catch(fail);
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      closed = true;
      unsubscribe();
      stop?.();
      actions.current = null;
      document.removeEventListener("visibilitychange", resume);
    };
  }, [uid, targetKey, key, isOnline, syncNow, attempt]);

  useEffect(() => { actions.current?.apply(); }, [dateFrom, dateTo]);

  return {
    ...view,
    loadMore: () => actions.current?.load(),
    replaceEntry: (row: Row) => actions.current?.replace(row),
  };
}
