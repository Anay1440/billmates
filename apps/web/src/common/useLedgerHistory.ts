import {
  expenseSchema,
  settlementSchema,
  type ExpenseRecord,
  type SettlementRecord,
} from "@billmates/schemas";
import {
  collection,
  onSnapshot,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";
import { expenseInvolvesPair } from "../utils/friendFilter";
import { loadedDateRange, twoWeekWindow, type DateWindow } from "./dateWindow";
import { drainQueryPages } from "./drainQueryPages";
import {
  getCachedHistory,
  setCachedHistory,
} from "./ledgerHistoryCache";
import {
  createFilterFetchState,
  loadMoreDateFilterPeriod,
  runDateFilterFetch,
} from "./ledgerFilterFetch";
import {
  LEDGER_PAGE_SIZE,
  ledgerQuery,
  ledgerStreams,
  type LedgerTarget,
} from "./ledgerQuery";
import {
  applyLiveWindowSnapshot,
  createLiveWindowState,
  dedupeRecords,
  replaceInWindowState,
} from "./liveWindowSync";

type Entry = ExpenseRecord | SettlementRecord;
const idOf = (row: Entry) =>
  "expenseId" in row ? row.expenseId : row.settlementId;
const dateOf = (row: Entry) =>
  "expenseDate" in row ? row.expenseDate : row.settlementDate;

export interface LedgerDateFilter {
  dateFrom: string;
  dateTo: string;
}

const empty = {
  expenses: [] as ExpenseRecord[],
  settlements: [] as SettlementRecord[],
  loading: true,
  loadingMore: false,
  loadError: false,
  period: null as DateWindow | null,
  canLoadMore: true,
  truncated: false,
  offlineFilterGap: false,
  isDateFiltered: false,
};

export function useLedgerHistory(
  uid: string,
  target: LedgerTarget | null,
  dateFilter?: LedgerDateFilter,
) {
  const { isOnline, recordSnapshot } = useOffline();
  const targetKey = JSON.stringify(target);
  const dateFrom = dateFilter?.dateFrom ?? "";
  const dateTo = dateFilter?.dateTo ?? "";
  const filterKey = JSON.stringify([dateFrom, dateTo]);
  const [view, setView] = useState(empty);
  const [attempt, setAttempt] = useState(0);
  const filterRef = useRef({ dateFrom, dateTo, isOnline });
  filterRef.current = { dateFrom, dateTo, isOnline };
  const actions = useRef<{
    load: () => Promise<void>;
    replace: (row: Entry) => void;
    applyFilter: (nextFrom: string, nextTo: string, online: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const ledger: LedgerTarget | null = JSON.parse(targetKey);
    if (!ledger) {
      setView(empty);
      return;
    }
    const cached = getCachedHistory<Entry>(uid, targetKey);
    const opened = cached ? cached.anchor : new Date();
    const initialWindow = twoWeekWindow(opened, 0);
    const filter = createFilterFetchState<Entry>();
    let periods = cached ? cached.periods : 0;
    let hasSessionCache = Boolean(cached);
    let closed = false;
    let busy = false;
    let failed = false;
    let truncated = cached ? cached.truncated : false;

    const { db } = getServices();
    const mine = new Set(ledger.kind === "friend" ? ledger.mine : []);
    const theirs = new Set(ledger.kind === "friend" ? ledger.theirs : []);
    const streams = ledgerStreams(ledger).map((stream, index) => {
      const streamKey = String(index);
      const saved = cached?.streams[streamKey];
      const base = createLiveWindowState<Entry>();
      if (saved) {
        base.live = [...saved.live];
        base.overflow = [...saved.overflow];
        base.older = [...saved.older];
      }
      return {
        stream,
        streamKey,
        source: collection(db, stream.name),
        cacheKey:
          ledger.kind === "friend"
            ? null
            : "group_" + stream.name + "_" + ledger.gid,
        ...base,
      };
    });

    function saveSessionCache() {
      const streamMap: Record<string, { live: Entry[]; overflow: Entry[]; older: Entry[] }> = {};
      for (const s of streams) {
        streamMap[s.streamKey] = {
          live: [...s.live],
          overflow: [...s.overflow],
          older: [...s.older],
        };
      }
      setCachedHistory(uid, targetKey, {
        anchor: opened,
        periods,
        streams: streamMap,
        truncated,
      });
    }

    function parseDocs(
      docs: QueryDocumentSnapshot[],
      state: (typeof streams)[number],
    ) {
      const rows: Entry[] = [];
      for (const doc of docs) {
        if (state.stream.name === "expenses") {
          const row = expenseSchema.safeParse(doc.data()).data;
          if (
            row &&
            (ledger?.kind !== "friend" ||
              expenseInvolvesPair(row, mine, theirs))
          )
            rows.push(row);
        } else {
          const row = settlementSchema.safeParse(doc.data()).data;
          if (row) rows.push(row);
        }
      }
      return rows;
    }

    const normalRange = () => loadedDateRange(opened, periods);

    function publish() {
      if (closed) return;
      const isDateFiltered = Boolean(
        filterRef.current.dateFrom || filterRef.current.dateTo,
      );
      const expenses = new Map<string, ExpenseRecord>();
      const settlements = new Map<string, SettlementRecord>();
      for (const row of filter.rows) {
        if ("expenseId" in row) expenses.set(row.expenseId, row);
        else settlements.set(row.settlementId, row);
      }
      for (const bucket of ["older", "overflow", "live"] as const) {
        for (const state of streams) {
          for (const row of state[bucket]) {
            if ("expenseId" in row) expenses.set(row.expenseId, row);
            else settlements.set(row.settlementId, row);
          }
        }
      }
      const baseLoading = !failed && !hasSessionCache && streams.some((s) => !s.ready);
      setView({
        expenses: [...expenses.values()],
        settlements: [...settlements.values()],
        loading: isDateFiltered
          ? filter.busy || (baseLoading && !filter.loaded)
          : baseLoading,
        loadingMore: busy || filter.busy,
        loadError: failed || filter.failed,
        period:
          isDateFiltered && filter.displayRange
            ? filter.displayRange
            : normalRange(),
        canLoadMore: isDateFiltered ? filter.canLoadMore : true,
        truncated: truncated || filter.truncated,
        offlineFilterGap: isDateFiltered && filter.offlineGap,
        isDateFiltered,
      });
    }

    async function fetchWindow(window: DateWindow, isCancelled: () => boolean) {
      return Promise.all(
        streams.map(async (state) => {
          const drained = await drainQueryPages(
            (cursor) =>
              ledgerQuery(state.source, uid, state.stream, window, cursor),
            LEDGER_PAGE_SIZE,
            null,
            isCancelled,
          );
          return {
            state,
            rows: parseDocs(drained.docs, state),
            truncated: drained.truncated,
          };
        }),
      );
    }

    async function fetchCombined(range: DateWindow, isCancelled: () => boolean) {
      const pages = await fetchWindow(range, isCancelled);
      return {
        rows: pages.flatMap((page) => page.rows),
        truncated: pages.some((page) => page.truncated),
      };
    }

    const applyFilter = (nextFrom: string, nextTo: string, online: boolean) =>
      runDateFilterFetch({
        state: filter,
        dateFrom: nextFrom,
        dateTo: nextTo,
        online,
        normalRange: normalRange(),
        idOf,
        isClosed: () => closed,
        fetchRange: fetchCombined,
        onPublish: publish,
      });

    const subscriptions = streams.map((state) => {
      const { source, stream, cacheKey } = state;
      if (cacheKey && !hasSessionCache) {
        void loadUserSnapshot<Entry[]>(uid, cacheKey)
          .then((saved) => {
            if (!saved || closed || state.ready) return;
            state.live = saved.data.filter(
              (row) =>
                dateOf(row) >= initialWindow.since &&
                dateOf(row) < initialWindow.until,
            );
            publish();
          })
          .catch(() => undefined);
      }
      return onSnapshot(
        ledgerQuery(source, uid, stream, initialWindow),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (closed) return;
          if (snapshot.metadata.fromCache) {
            if (!state.ready && !cacheKey && !snapshot.empty) {
              state.live = parseDocs(snapshot.docs, state);
              publish();
            }
            return;
          }
          applyLiveWindowSnapshot({
            snapshot,
            state,
            pageSize: LEDGER_PAGE_SIZE,
            idOf,
            parseDocs: (docs) => parseDocs(docs, state),
            buildDrainQuery: (cursor) =>
              ledgerQuery(source, uid, stream, initialWindow, cursor),
            isClosed: () => closed,
            onTruncated: () => {
              truncated = true;
            },
            onUpdate: () => {
              hasSessionCache = true;
              saveSessionCache();
              publish();
              if (cacheKey) {
                void recordSnapshot(
                  cacheKey,
                  dedupeRecords([...state.live, ...state.overflow], idOf),
                );
              }
            },
            onError: () => {
              failed = true;
              publish();
            },
          });
        },
        () => {
          state.ready = false;
          failed = true;
          publish();
        },
      );
    });

    actions.current = {
      async load() {
        if (busy || filter.busy) return;
        const { dateFrom: df, dateTo: dt, isOnline: online } = filterRef.current;
        if (failed && streams.some((s) => !s.ready)) {
          setAttempt((n) => n + 1);
          return;
        }
        if (df || dt) {
          if (filter.failed) {
            applyFilter(df, dt, online);
            return;
          }
          await loadMoreDateFilterPeriod({
            state: filter,
            dateFrom: df,
            dateTo: dt,
            online,
            normalRange: normalRange(),
            idOf,
            isClosed: () => closed,
            fetchRange: fetchCombined,
            onPublish: publish,
          });
          return;
        }
        if (!hasSessionCache && streams.some((s) => !s.ready)) return;
        busy = true;
        failed = false;
        publish();
        const next = periods + 1;
        try {
          const pages = await fetchWindow(twoWeekWindow(opened, next), () => closed);
          if (closed) return;
          for (const page of pages) {
            page.state.older = dedupeRecords([...page.state.older, ...page.rows], idOf);
            if (page.truncated) truncated = true;
          }
          periods = next;
          saveSessionCache();
        } catch {
          failed = true;
        } finally {
          busy = false;
          publish();
        }
      },
      replace(row) {
        const id = idOf(row);
        filter.rows = filter.rows.map((prev) => (idOf(prev) === id ? row : prev));
        for (const state of streams) replaceInWindowState(state, row, idOf);
        saveSessionCache();
        publish();
      },
      applyFilter,
    };

    if (hasSessionCache) publish();
    else setView(empty);

    if (filterRef.current.dateFrom || filterRef.current.dateTo) {
      applyFilter(filterRef.current.dateFrom, filterRef.current.dateTo, filterRef.current.isOnline);
    }
    return () => {
      closed = true;
      actions.current = null;
      subscriptions.forEach((stop) => stop());
    };
  }, [uid, targetKey, recordSnapshot, attempt]);

  useEffect(() => {
    actions.current?.applyFilter(dateFrom, dateTo, isOnline);
  }, [filterKey, isOnline, targetKey, attempt]);

  return {
    ...view,
    loading: view.loading && isOnline,
    loadMore: () => actions.current?.load(),
    replaceEntry: (row: Entry) => actions.current?.replace(row),
  };
}
