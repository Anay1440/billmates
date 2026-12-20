import { addDays, format, isValid, parseISO, startOfDay, subDays } from "date-fns";

export const HISTORY_WINDOW_DAYS = 14;

export interface DateWindow {
  since: string;
  until: string;
}

/**
 * Returns the contiguous 14-day half-open window [since, until) for the given
 * period offset anchored to `anchor`. Period 0 covers the previous 2 weeks
 * through the end of `anchor`'s local day; period 1 covers the 2 weeks before
 * that, and so on.
 */
export function twoWeekWindow(anchor: Date, period = 0): DateWindow {
  const end = addDays(startOfDay(anchor), 1);
  return {
    since: subDays(end, (period + 1) * HISTORY_WINDOW_DAYS).toISOString(),
    until: subDays(end, period * HISTORY_WINDOW_DAYS).toISOString(),
  };
}

/**
 * Returns the cumulative half-open window covering periods 0 through `periods`.
 */
export function loadedDateRange(anchor: Date, periods = 0): DateWindow {
  return {
    since: twoWeekWindow(anchor, periods).since,
    until: twoWeekWindow(anchor, 0).until,
  };
}

/**
 * Formats a half-open [since, until) ISO window as an inclusive display label,
 * e.g. "8 Dec 2026 – 21 Dec 2026".
 */
export function formatLoadedRange(window: DateWindow): string {
  const start = new Date(window.since);
  const end = subDays(new Date(window.until), 1);
  return `${format(start, "d MMM yyyy")} – ${format(end, "d MMM yyyy")}`;
}

export interface DateFilterPlan {
  /** Total range displayed to the user while this filter is active. */
  displayRange: DateWindow;
  /** Whether the entire requested range is fixed (no "Load older"). */
  bounded: boolean;
  /** True when the filter is inverted (dateFrom > dateTo) so no query is needed. */
  empty: boolean;
  /** Sub-windows missing from the already-loaded normal history. */
  missingRanges: DateWindow[];
}

function parseFilterDay(value: string): Date | null {
  if (!value) return null;
  const parsed = parseISO(value);
  return isValid(parsed) ? startOfDay(parsed) : null;
}

/**
 * Computes which date windows must be fetched from Firestore to satisfy a
 * ledger date filter (`dateFrom` and/or `dateTo`), reusing `loaded` where
 * possible so already-fetched history is not re-read.
 */
export function computeDateFilterPlan(
  dateFrom: string,
  dateTo: string,
  loaded: DateWindow,
  filterPeriods = 0,
): DateFilterPlan | null {
  const from = parseFilterDay(dateFrom);
  const to = parseFilterDay(dateTo);
  if (!from && !to) return null;

  if (from && to) {
    if (from.getTime() > to.getTime()) {
      const displayRange = {
        since: from.toISOString(),
        until: addDays(to, 1).toISOString(),
      };
      return { displayRange, bounded: true, empty: true, missingRanges: [] };
    }
    const displayRange = {
      since: from.toISOString(),
      until: addDays(to, 1).toISOString(),
    };
    return {
      displayRange,
      bounded: true,
      empty: false,
      missingRanges: subtractWindow(displayRange, loaded),
    };
  }

  if (from) {
    const end = new Date(loaded.until);
    const displayRange = {
      since: from.toISOString(),
      until: (from.getTime() >= end.getTime() ? addDays(from, 1) : end).toISOString(),
    };
    return {
      displayRange,
      bounded: true,
      empty: from.getTime() >= end.getTime(),
      missingRanges:
        from.getTime() >= end.getTime() ? [] : subtractWindow(displayRange, loaded),
    };
  }

  // Only `dateTo` is set: load 2-week windows anchored to `dateTo`.
  const anchorTo = to!;
  const displayRange = loadedDateRange(anchorTo, filterPeriods);
  return {
    displayRange,
    bounded: false,
    empty: false,
    missingRanges: subtractWindow(displayRange, loaded),
  };
}

/**
 * Returns the sub-ranges of `target` that fall outside `covered`.
 */
export function subtractWindow(target: DateWindow, covered: DateWindow): DateWindow[] {
  const tStart = Date.parse(target.since);
  const tEnd = Date.parse(target.until);
  const cStart = Date.parse(covered.since);
  const cEnd = Date.parse(covered.until);
  if (tStart >= tEnd) return [];
  if (cEnd <= tStart || cStart >= tEnd) return [target];
  const result: DateWindow[] = [];
  if (tStart < cStart) {
    result.push({ since: target.since, until: covered.since });
  }
  if (tEnd > cEnd) {
    result.push({ since: covered.until, until: target.until });
  }
  return result;
}
