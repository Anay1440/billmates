import type {
  Query,
  QueryDocumentSnapshot,
  QuerySnapshot,
} from "firebase/firestore";
import { drainQueryPages } from "./drainQueryPages";

export interface LiveWindowState<T> {
  live: T[];
  overflow: T[];
  older: T[];
  liveIds: string[];
  ready: boolean;
  drainId: number;
}

export function dedupeRecords<T>(
  rows: T[],
  idOf: (row: T) => string,
): T[] {
  const map = new Map<string, T>();
  for (const row of rows) map.set(idOf(row), row);
  return [...map.values()];
}

export function createLiveWindowState<T>(): LiveWindowState<T> {
  return {
    live: [],
    overflow: [],
    older: [],
    liveIds: [],
    ready: false,
    drainId: 0,
  };
}

export function replaceInWindowState<T>(
  state: LiveWindowState<T>,
  row: T,
  idOf: (item: T) => string,
) {
  const id = idOf(row);
  state.live = state.live.map((item) => (idOf(item) === id ? row : item));
  state.overflow = state.overflow.map((item) => (idOf(item) === id ? row : item));
  state.older = state.older.map((item) => (idOf(item) === id ? row : item));
}

/**
 * Applies a server snapshot for a two-week live window, automatically draining
 * any remaining pages whenever the window hits `pageSize` so the full two-week
 * period is always displayed without gaps or partial-history prompts.
 */
export function applyLiveWindowSnapshot<T>(opts: {
  snapshot: QuerySnapshot;
  state: LiveWindowState<T>;
  pageSize: number;
  idOf: (row: T) => string;
  parseDocs: (docs: QueryDocumentSnapshot[]) => T[];
  buildDrainQuery: (
    cursor: QueryDocumentSnapshot,
    isFirst: boolean,
  ) => Query;
  isClosed: () => boolean;
  onUpdate: (complete: boolean) => void;
  onTruncated: () => void;
  onError: () => void;
}) {
  const {
    snapshot,
    state,
    pageSize,
    idOf,
    parseDocs,
    buildDrainQuery,
    isClosed,
    onUpdate,
    onTruncated,
    onError,
  } = opts;
  const rows = parseDocs(snapshot.docs);
  const full = snapshot.size === pageSize;
  const last = snapshot.docs.at(-1);
  const prevLiveIds = state.liveIds;
  const prevLive = state.live;
  const hadReady = state.ready;
  state.liveIds = snapshot.docs.map((doc) => doc.id);
  state.live = rows;

  if (!full || !last) {
    state.drainId += 1;
    state.overflow = [];
    state.ready = true;
    onUpdate(true);
    return;
  }

  if (hadReady) {
    const index = prevLiveIds.indexOf(last.id);
    if (index >= 0) {
      const displaced = new Set(prevLiveIds.slice(index + 1));
      state.overflow = dedupeRecords(
        [
          ...prevLive.filter((row) => displaced.has(idOf(row))),
          ...state.overflow,
        ],
        idOf,
      );
      onUpdate(true);
      return;
    }
    if (state.overflow.some((row) => idOf(row) === last.id)) {
      onUpdate(true);
      return;
    }
  }

  const drainId = ++state.drainId;
  const isCancelled = () => isClosed() || drainId !== state.drainId;
  let firstCall = true;
  void drainQueryPages(
    (cursor) => {
      const isFirst = firstCall;
      firstCall = false;
      return buildDrainQuery(cursor ?? last, isFirst);
    },
    pageSize,
    last,
    isCancelled,
  )
    .then((drained) => {
      if (isCancelled()) return;
      state.overflow = parseDocs(drained.docs);
      if (drained.truncated) onTruncated();
      state.ready = true;
      onUpdate(true);
    })
    .catch(() => {
      if (isCancelled()) return;
      onError();
    });
}
