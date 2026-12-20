import {
  expenseSchema,
  settlementSchema,
  type ExpenseRecord,
  type SettlementRecord,
} from "@billmates/schemas";
import {
  collection,
  getDocsFromServer,
  onSnapshot,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";
import { expenseInvolvesPair } from "../utils/friendFilter";
import {
  ledgerQuery,
  ledgerStreams,
  ledgerWindow,
  LEDGER_PAGE_SIZE,
  ledgerBoundary,
  type LedgerTarget,
} from "./ledgerQuery";

type Entry = ExpenseRecord | SettlementRecord;
const idOf = (row: Entry) =>
  "expenseId" in row ? row.expenseId : row.settlementId;
const dateOf = (row: Entry) =>
  "expenseDate" in row ? row.expenseDate : row.settlementDate;
const empty = {
  expenses: [] as ExpenseRecord[],
  settlements: [] as SettlementRecord[],
  loading: true,
  loadingMore: false,
  loadError: false,
  partial: false,
  period: null as ReturnType<typeof ledgerWindow> | null,
  periodEmpty: false,
};

export function useLedgerHistory(uid: string, target: LedgerTarget | null) {
  const { isOnline, recordSnapshot } = useOffline();
  const targetKey = JSON.stringify(target);
  const [view, setView] = useState(empty);
  const [attempt, setAttempt] = useState(0);
  const actions = useRef<{
    load: () => Promise<void>;
    replace: (row: Entry) => void;
  } | null>(null);

  useEffect(() => {
    const ledger: LedgerTarget | null = JSON.parse(targetKey);
    setView(empty);
    if (!ledger) return;
    const opened = new Date();
    const window = ledgerWindow(opened);
    let period = 0;
    const { db } = getServices();
    const mine = new Set(ledger.kind === "friend" ? ledger.mine : []);
    const theirs = new Set(ledger.kind === "friend" ? ledger.theirs : []);
    let closed = false;
    let busy = false;
    let failed = false;
    const streams = ledgerStreams(ledger).map((stream) => ({
      stream,
      source: collection(db, stream.name),
      cacheKey:
        ledger.kind === "friend"
          ? null
          : "group_" + stream.name + "_" + ledger.gid,
      live: [] as Entry[],
      older: [] as Entry[],
      liveIds: [] as string[],
      cursor: null as QueryDocumentSnapshot | null,
      ready: false,
      head: null as QueryDocumentSnapshot | null,
      paged: false,
    }));

    function positions() {
      return JSON.stringify([
        period,
        ...streams.map(({ cursor, stream }) => [
          cursor?.id,
          cursor?.get(
            stream.name === "expenses" ? "expenseDate" : "settlementDate",
          ),
        ]),
      ]);
    }

    function publish() {
      if (closed) return;
      const range = ledgerWindow(opened, period);
      const boundary = ledgerBoundary(
        streams.map(({ cursor, stream }) =>
          cursor?.get(
            stream.name === "expenses" ? "expenseDate" : "settlementDate",
          ),
        ),
      );
      let periodEmpty = true;
      const expenses = new Map<string, ExpenseRecord>();
      const settlements = new Map<string, SettlementRecord>();
      // Prefer live copies when pair and multi-person queries overlap.
      for (const bucket of ["older", "live"] as const) {
        for (const stream of streams) {
          for (const row of stream[bucket]) {
            const date = dateOf(row);
            if (date < boundary) continue;
            if (date >= range.since && date < range.until) periodEmpty = false;
            if ("expenseId" in row) expenses.set(row.expenseId, row);
            else settlements.set(row.settlementId, row);
          }
        }
      }
      setView({
        expenses: [...expenses.values()],
        settlements: [...settlements.values()],
        loading: !failed && streams.some((s) => !s.ready),
        loadingMore: busy,
        loadError: failed,
        period: range,
        partial: Boolean(boundary),
        periodEmpty,
      });
    }

    function parse(snapshot: QuerySnapshot, state: (typeof streams)[number]) {
      const rows: Entry[] = [];
      for (const doc of snapshot.docs) {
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

    const subscriptions = streams.map((state) => {
      const { source, stream, cacheKey } = state;
      if (cacheKey) {
        void loadUserSnapshot<Entry[]>(uid, cacheKey)
          .then((saved) => {
            if (!saved || closed || state.ready) return;
            state.live = saved.data.filter(
              (row) =>
                dateOf(row) >= window.since && dateOf(row) < window.until,
            );
            publish();
          })
          .catch(() => undefined);
      }
      return onSnapshot(
        ledgerQuery(source, uid, stream, window),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (closed) return;
          if (snapshot.metadata.fromCache) {
            if (!state.ready && !cacheKey && !snapshot.empty) {
              state.live = parse(snapshot, state);
              publish();
            }
            return;
          }
          const rows = parse(snapshot, state);
          const full = snapshot.size === LEDGER_PAGE_SIZE;
          const last = snapshot.docs.at(-1);
          state.head = full ? (last ?? null) : null;
          if (state.paged && full && last) {
            // New arrivals may displace a live row after the user paged past it.
            const index = state.liveIds.indexOf(last.id);
            if (index >= 0) {
              const displaced = new Set(state.liveIds.slice(index + 1));
              state.older.unshift(
                ...state.live.filter((row) => displaced.has(idOf(row))),
              );
            } else if (!state.older.some((row) => idOf(row) === last.id)) {
              // A disjoint live window invalidates the shared history boundary.
              period = 0;
              for (const other of streams) {
                other.older = [];
                other.paged = false;
                other.cursor = other.head;
              }
            }
          }
          if (!state.paged) state.cursor = state.head;
          state.liveIds = snapshot.docs.map((doc) => doc.id);
          state.live = rows;
          state.ready = true;
          publish();
          if (cacheKey) void recordSnapshot(cacheKey, rows);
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
        if (busy) return;
        if (streams.some((s) => !s.ready)) {
          if (failed) setAttempt((n) => n + 1);
          return;
        }
        busy = true;
        failed = false;
        publish();
        const before = positions();
        const unfinished = streams.filter((s) => s.cursor);
        const next = unfinished.length ? period : period + 1;
        const range = ledgerWindow(opened, next);
        const requests = unfinished.length ? unfinished : streams;
        try {
          // Commit together so a failed query never advances just one side.
          const pages = await Promise.all(
            requests.map(async (state) => {
              const { source, stream, cursor } = state;
              const snapshot = await getDocsFromServer(
                ledgerQuery(source, uid, stream, range, cursor),
              );
              return { state, snapshot, rows: parse(snapshot, state) };
            }),
          );
          // A live update may have reset the period or changed another query.
          if (closed || failed || before !== positions()) return;
          for (const { state, snapshot, rows } of pages) {
            state.older.push(...rows);
            state.cursor =
              snapshot.size === LEDGER_PAGE_SIZE ? snapshot.docs.at(-1)! : null;
          }
          for (const state of streams) state.paged = true;
          period = next;
        } catch {
          failed = true;
        } finally {
          busy = false;
          publish();
        }
      },
      replace(row) {
        for (const state of streams) {
          state.older = state.older.map((previous) =>
            idOf(previous) === idOf(row) ? row : previous,
          );
        }
        publish();
      },
    };
    return () => {
      closed = true;
      actions.current = null;
      subscriptions.forEach((stop) => stop());
    };
  }, [uid, targetKey, recordSnapshot, attempt]);

  return {
    ...view,
    loading: view.loading && isOnline,
    loadMore: () => actions.current?.load(),
    replaceEntry: (row: Entry) => actions.current?.replace(row),
  };
}
