import {
  expenseSchema,
  importJobSummarySchema,
  settlementSchema,
  type ExpenseRecord,
  type ImportJobSummary,
  type SettlementRecord,
} from "@billmates/schemas";
import {
  collection,
  onSnapshot,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import {
  loadedDateRange,
  twoWeekWindow,
  type DateWindow,
} from "../common/dateWindow";
import { drainQueryPages } from "../common/drainQueryPages";
import {
  getCachedHistory,
  setCachedHistory,
} from "../common/ledgerHistoryCache";
import {
  applyLiveWindowSnapshot,
  createLiveWindowState,
  dedupeRecords,
  replaceInWindowState,
} from "../common/liveWindowSync";
import { getServices } from "../firebase";
import { useCacheGeneration } from "../common/useCacheGeneration";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";
import { activityKey, type ActivityRecord } from "./activityPages";
import { ACTIVITY_PAGE_SIZE, activityQuery } from "./activityQuery";

const HISTORY_TTL = 5 * 60_000;
const CACHE_CAP = 250;

type StreamName = "expenses" | "settlements" | "importActivity";

interface CachedStream<T> {
  rows: T[];
  period?: DateWindow;
  periods?: number;
  historyAt?: number;
}

const STREAM_SPECS = [
  { name: "expenses" as const, schema: expenseSchema },
  { name: "settlements" as const, schema: settlementSchema },
  { name: "importActivity" as const, schema: importJobSummarySchema },
];

const idOf = (row: ActivityRecord) => activityKey(row).id;
const cursorOf = (doc?: QueryDocumentSnapshot | null) =>
  doc ? { createdAt: String(doc.get("createdAt")), id: doc.id } : undefined;

export function useActivityHistory(uid: string) {
  const { recordSnapshot, isOnline } = useOffline();
  const { generation, reopen } = useCacheGeneration(uid, "activity");
  const [attempt, retry] = useState(0);
  const [view, setView] = useState<{
    expenses: ExpenseRecord[];
    settlements: SettlementRecord[];
    imports: ImportJobSummary[];
    loading: boolean;
    loadingMore: boolean;
    loadError: boolean;
    period: DateWindow | null;
    truncated: boolean;
  }>({
    expenses: [],
    settlements: [],
    imports: [],
    loading: true,
    loadingMore: false,
    loadError: false,
    period: null,
    truncated: false,
  });

  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
  const actions = useRef<{
    load: () => Promise<void>;
    replace: (name: StreamName, row: ActivityRecord) => void;
  } | null>(null);

  useEffect(() => {
    if (generation === undefined) {
      setView(v => ({ ...v, expenses: [], settlements: [], imports: [], period: null, loading: !reopen }));
      return;
    }
    const sessionKey = "activity:" + generation;
    const cached = getCachedHistory<ActivityRecord>(uid, sessionKey);
    let closed = false;
    let busy = false;
    let failed = false;
    let truncated = cached ? cached.truncated : false;
    const anchor = cached ? cached.anchor : new Date();
    const initialWindow = twoWeekWindow(anchor, 0);
    let periods = cached ? cached.periods : 0;
    let cachedPeriod: DateWindow | null = null;
    let historyAt: number | undefined = cached ? cached.savedAt : undefined;
    const { db } = getServices();

    const streams = STREAM_SPECS.map((spec) => {
      const saved = cached?.streams[spec.name];
      const base = createLiveWindowState<ActivityRecord>();
      if (saved) {
        base.live = [...saved.live];
        base.overflow = [...saved.overflow];
        base.older = [...saved.older];
      }
      return {
        name: spec.name,
        schema: spec.schema,
        source: collection(db, spec.name),
        key: "activity_" + spec.name,
        hasCache: Boolean(cached),
        ...base,
      };
    });

    function saveSessionCache() {
      const streamMap: Record<
        string,
        { live: ActivityRecord[]; overflow: ActivityRecord[]; older: ActivityRecord[] }
      > = {};
      for (const s of streams) {
        streamMap[s.name] = {
          live: [...s.live],
          overflow: [...s.overflow],
          older: [...s.older],
        };
      }
      setCachedHistory(uid, sessionKey, {
        anchor,
        periods,
        streams: streamMap,
        truncated,
      });
    }

    function parseDocs(
      docs: QueryDocumentSnapshot[],
      state: (typeof streams)[number],
    ): ActivityRecord[] {
      const out: ActivityRecord[] = [];
      for (const d of docs) {
        const parsed = state.schema.safeParse(d.data());
        if (parsed.success) out.push(parsed.data);
      }
      return out;
    }

    const combinedRows = (state: (typeof streams)[number]) =>
      dedupeRecords([...state.older, ...state.overflow, ...state.live], idOf);

    function persistStream(state: (typeof streams)[number]) {
      const payload: CachedStream<ActivityRecord> = {
        rows: combinedRows(state).slice(0, CACHE_CAP),
        period: loadedDateRange(anchor, periods),
        periods,
        historyAt,
      };
      void recordSnapshot(state.key, payload, generation);
    }

    function publish() {
      if (closed) return;
      const hasAnyCache = streams.some((s) => s.hasCache);
      setView({
        expenses: combinedRows(streams[0]!) as ExpenseRecord[],
        settlements: combinedRows(streams[1]!) as SettlementRecord[],
        imports: combinedRows(streams[2]!) as ImportJobSummary[],
        loading: !failed && !hasAnyCache && streams.some((s) => !s.ready),
        loadingMore: busy,
        loadError: failed,
        period:
          !isOnlineRef.current && cachedPeriod
            ? cachedPeriod
            : loadedDateRange(anchor, periods),
        truncated,
      });
    }

    const cacheReady = Promise.all(
      streams.map(async (state) => {
        try {
          const saved = await loadUserSnapshot<
            CachedStream<ActivityRecord> | ActivityRecord[]
          >(uid, state.key);
          if (closed || !saved || cached) return;
          const raw = Array.isArray(saved.data)
            ? { rows: saved.data }
            : saved.data;
          const rows = raw.rows.flatMap((row) => {
            const parsed = state.schema.safeParse(row);
            return parsed.success ? [parsed.data] : [];
          });
          state.hasCache = true;
          const freshHistory = Boolean(
            raw.historyAt && Date.now() - raw.historyAt < HISTORY_TTL,
          );
          if (raw.period && (!cachedPeriod || raw.period.since < cachedPeriod.since)) {
            cachedPeriod = raw.period;
          }
          if (freshHistory && (raw.periods ?? 0) > periods) {
            periods = raw.periods ?? 0;
            historyAt = raw.historyAt;
          }
          if (!state.ready) {
            const split = initialWindow.since;
            state.live = rows.filter((r) => r.createdAt >= split);
            if (freshHistory || !isOnlineRef.current) {
              state.older = rows.filter((r) => r.createdAt < split);
            }
          }
        } catch {
          // Ignore corrupted cache entries.
        }
      }),
    ).then(publish);

    const unsubscribes = streams.map((state) =>
      onSnapshot(
        activityQuery(state.source, uid, state.name, initialWindow),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.fromCache) return;
          void cacheReady.then(() => {
            if (closed) return;
            applyLiveWindowSnapshot({
              snapshot,
              state,
              pageSize: ACTIVITY_PAGE_SIZE,
              idOf,
              parseDocs: (docs) => parseDocs(docs, state),
              buildDrainQuery: (cursor) =>
                activityQuery(
                  state.source,
                  uid,
                  state.name,
                  initialWindow,
                  cursorOf(cursor),
                ),
              isClosed: () => closed,
              onTruncated: () => {
                truncated = true;
              },
              onUpdate: () => {
                saveSessionCache();
                publish();
                persistStream(state);
              },
              onError: () => {
                failed = true;
                publish();
              },
            });
          });
        },
        () => {
          state.ready = false;
          failed = true;
          publish();
        },
      ),
    );

    actions.current = {
      async load() {
        if (busy) return;
        if (failed && streams.some((s) => !s.ready)) {
          retry((n) => n + 1);
          return;
        }
        if (streams.some((s) => !s.ready)) return;
        busy = true;
        failed = false;
        publish();
        const next = periods + 1;
        const range = twoWeekWindow(anchor, next);
        try {
          const pages = await Promise.all(
            streams.map(async (state) => {
              const drained = await drainQueryPages(
                (docCursor) =>
                  activityQuery(
                    state.source,
                    uid,
                    state.name,
                    range,
                    cursorOf(docCursor),
                  ),
                ACTIVITY_PAGE_SIZE,
                null,
                () => closed,
              );
              return {
                state,
                rows: parseDocs(drained.docs, state),
                truncated: drained.truncated,
              };
            }),
          );
          if (closed) return;
          for (const page of pages) {
            page.state.older = dedupeRecords(
              [...page.state.older, ...page.rows],
              idOf,
            );
            if (page.truncated) truncated = true;
          }
          periods = next;
          historyAt = historyAt ?? Date.now();
          saveSessionCache();
          for (const state of streams) persistStream(state);
        } catch {
          failed = true;
        } finally {
          busy = false;
          publish();
        }
      },
      replace(name, row) {
        const state = streams.find((s) => s.name === name);
        if (!state) return;
        replaceInWindowState(state, row, idOf);
        saveSessionCache();
        publish();
        persistStream(state);
      },
    };

    if (cached) publish();

    return () => {
      closed = true;
      actions.current = null;
      unsubscribes.forEach((stop) => stop());
    };
  }, [uid, recordSnapshot, attempt, generation]);

  return {
    ...view, reopen,
    loading: view.loading && isOnline,
    canLoadMore: true,
    loadMore: () => actions.current?.load(),
    replaceExpense: (row: ExpenseRecord) =>
      actions.current?.replace("expenses", row),
    replaceSettlement: (row: SettlementRecord) =>
      actions.current?.replace("settlements", row),
    replaceImport: (row: ImportJobSummary) =>
      actions.current?.replace("importActivity", row),
    retry: () => retry((n) => n + 1),
  };
}
