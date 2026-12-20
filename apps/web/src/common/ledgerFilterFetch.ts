import {
  computeDateFilterPlan,
  subtractWindow,
  twoWeekWindow,
  type DateWindow,
} from "./dateWindow";
import { dedupeRecords } from "./liveWindowSync";

export interface FilterFetchState<T> {
  periods: number;
  activeKey: string;
  reqId: number;
  busy: boolean;
  failed: boolean;
  truncated: boolean;
  offlineGap: boolean;
  loaded: boolean;
  rows: T[];
  displayRange: DateWindow | null;
  canLoadMore: boolean;
}

export function createFilterFetchState<T>(): FilterFetchState<T> {
  return {
    periods: 0,
    activeKey: "",
    reqId: 0,
    busy: false,
    failed: false,
    truncated: false,
    offlineGap: false,
    loaded: false,
    rows: [],
    displayRange: null,
    canLoadMore: true,
  };
}

export function resetFilterFetchState<T>(state: FilterFetchState<T>) {
  state.reqId += 1;
  state.rows = [];
  state.activeKey = "";
  state.periods = 0;
  state.displayRange = null;
  state.canLoadMore = true;
  state.busy = false;
  state.failed = false;
  state.truncated = false;
  state.loaded = false;
  state.offlineGap = false;
}

export function runDateFilterFetch<T>(opts: {
  state: FilterFetchState<T>;
  dateFrom: string;
  dateTo: string;
  online: boolean;
  normalRange: DateWindow;
  idOf: (row: T) => string;
  isClosed: () => boolean;
  fetchRange: (
    range: DateWindow,
    isCancelled: () => boolean,
  ) => Promise<{ rows: T[]; truncated: boolean }>;
  onPublish: () => void;
}) {
  const {
    state,
    dateFrom,
    dateTo,
    online,
    normalRange,
    idOf,
    isClosed,
    fetchRange,
    onPublish,
  } = opts;
  const key = JSON.stringify([dateFrom, dateTo]);
  if (key !== state.activeKey) {
    state.activeKey = key;
    state.periods = 0;
    state.rows = [];
    state.failed = false;
    state.truncated = false;
    state.loaded = false;
    state.offlineGap = false;
  }
  const plan = computeDateFilterPlan(dateFrom, dateTo, normalRange, state.periods);
  if (!plan) {
    resetFilterFetchState(state);
    onPublish();
    return;
  }
  state.displayRange = plan.displayRange;
  state.canLoadMore = !plan.bounded;
  if (plan.empty || plan.missingRanges.length === 0) {
    state.reqId += 1;
    state.busy = false;
    state.failed = false;
    state.offlineGap = false;
    state.loaded = true;
    onPublish();
    return;
  }
  if (!online) {
    state.reqId += 1;
    state.busy = false;
    state.failed = false;
    state.offlineGap = true;
    onPublish();
    return;
  }
  const reqId = ++state.reqId;
  state.busy = true;
  state.failed = false;
  state.offlineGap = false;
  onPublish();
  const isCancelled = () => isClosed() || reqId !== state.reqId;
  void (async () => {
    try {
      const collected: T[] = [];
      let anyTruncated = false;
      for (const missing of plan.missingRanges) {
        const result = await fetchRange(missing, isCancelled);
        if (isCancelled()) return;
        collected.push(...result.rows);
        if (result.truncated) anyTruncated = true;
      }
      if (isCancelled()) return;
      state.rows = dedupeRecords([...state.rows, ...collected], idOf);
      state.truncated = state.truncated || anyTruncated;
      state.loaded = true;
    } catch {
      if (!isCancelled()) state.failed = true;
    } finally {
      if (!isCancelled()) {
        state.busy = false;
        onPublish();
      }
    }
  })();
}

export async function loadMoreDateFilterPeriod<T>(opts: {
  state: FilterFetchState<T>;
  dateFrom: string;
  dateTo: string;
  online: boolean;
  normalRange: DateWindow;
  idOf: (row: T) => string;
  isClosed: () => boolean;
  fetchRange: (
    range: DateWindow,
    isCancelled: () => boolean,
  ) => Promise<{ rows: T[]; truncated: boolean }>;
  onPublish: () => void;
}) {
  const {
    state,
    dateFrom,
    dateTo,
    online,
    normalRange,
    idOf,
    isClosed,
    fetchRange,
    onPublish,
  } = opts;
  if (dateFrom) return;
  const nextPeriod = state.periods + 1;
  const plan = computeDateFilterPlan(dateFrom, dateTo, normalRange, nextPeriod);
  if (!plan) return;
  if (!online) {
    state.offlineGap = true;
    onPublish();
    return;
  }
  const reqId = ++state.reqId;
  state.busy = true;
  state.failed = false;
  state.offlineGap = false;
  onPublish();
  const isCancelled = () => isClosed() || reqId !== state.reqId;
  try {
    const slice = twoWeekWindow(new Date(dateTo + "T00:00:00"), nextPeriod);
    const missing = subtractWindow(slice, normalRange);
    const added: T[] = [];
    for (const range of missing) {
      const result = await fetchRange(range, isCancelled);
      if (isCancelled()) return;
      added.push(...result.rows);
      if (result.truncated) state.truncated = true;
    }
    state.rows = dedupeRecords([...state.rows, ...added], idOf);
    state.periods = nextPeriod;
    state.displayRange = plan.displayRange;
    state.loaded = true;
  } catch {
    if (!isCancelled()) state.failed = true;
  } finally {
    if (!isCancelled()) {
      state.busy = false;
      onPublish();
    }
  }
}
