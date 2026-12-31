import { Spinner } from "./ActionButton";
import { formatLoadedRange, type DateWindow } from "./dateWindow";

export interface LedgerPagingProps {
  reopen?: () => void;
  period: DateWindow | null;
  loading: boolean;
  loadingMore: boolean;
  loadError: boolean;
  isOnline: boolean;
  empty?: boolean;
  canLoadMore?: boolean;
  truncated?: boolean;
  historyReset?: boolean;
  cacheError?: boolean;
  hasEarlierRanges?: boolean;
  refreshingHistory?: boolean;
  offlineFilterGap?: boolean;
  loadMore: () => void | Promise<void> | undefined;
}

export function LedgerPaging({ history }: { history: LedgerPagingProps }) {
  const {
    period,
    loading,
    loadingMore,
    loadError,
    isOnline,
    empty = false,
    canLoadMore = true,
    truncated = false,
    refreshingHistory = false,
    historyReset = false,
    cacheError = false,
    hasEarlierRanges = false,
    offlineFilterGap = false,
    loadMore,
  } = history;
  if (history.reopen) return (
    <p role="status" className="my-3 text-sm">
      Saved history was cleared on this device.{" "}
      <button className="bm-back underline" onClick={history.reopen}>Reload history</button>
    </p>
  );
  if (loading || !period) return null;
  const rangeLabel = formatLoadedRange(period);
  const showError = loadError;
  const showOfflineGap = !showError && offlineFilterGap && !empty;
  const showLoaded = !showError && !offlineFilterGap && !empty;
  const showOfflineHint = !isOnline && !offlineFilterGap && canLoadMore;
  const hasMessage = historyReset || cacheError || refreshingHistory || showError || showOfflineGap || showLoaded || truncated || showOfflineHint;

  return (
    <div
      className={`mt-3 flex flex-wrap items-center gap-2 ${
        hasMessage ? "justify-between" : "justify-end"
      }`}
    >
      {hasMessage ? (
        <div className="min-w-0 space-y-0.5">
          {showError ? (
            <p role="alert" className="text-xs text-[var(--bm-negative)]">
              Could not load entries for {rangeLabel}. Try again.
            </p>
          ) : showOfflineGap ? (
            <p role="status" className="text-xs text-[var(--bm-text-muted)]">
              Reconnect to load entries for {rangeLabel}.
            </p>
          ) : showLoaded ? (
            <p role="status" className="text-xs text-[var(--bm-text-muted)]">
              Loaded {rangeLabel}{hasEarlierRanges && " and earlier saved entries"}
            </p>
          ) : null}
          {refreshingHistory && !showError && (
            <p role="status" className="text-xs text-[var(--bm-text-muted)]">Checking for changes…</p>
          )}
          {historyReset && canLoadMore && (
            <p role="status" className="text-xs text-[var(--bm-text-muted)]">
              Saved history expired. Load older entries again when you need them.
            </p>
          )}
          {cacheError && (
            <p role="status" className="text-xs text-[var(--bm-negative)]">Couldn’t save history on this device. Check available storage.</p>
          )}
          {truncated ? (
            <p className="text-xs text-[var(--bm-text-muted)]">
              Showing the newest records in this date range.
            </p>
          ) : null}
          {showOfflineHint ? (
            <p className="text-xs text-[var(--bm-text-muted)]">
              Reconnect to load older entries.
            </p>
          ) : null}
        </div>
      ) : null}
      {canLoadMore || loadError ? (
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-1.5 text-xs font-medium text-[var(--bm-text)] transition hover:bg-[var(--bm-surface-alt)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          disabled={loadingMore || refreshingHistory || !isOnline}
          aria-busy={loadingMore || undefined}
          onClick={() => void loadMore()}
        >
          {loadingMore && <Spinner size={14} />}
          {loadingMore
            ? "Loading…"
            : loadError
              ? "Retry"
              : "Load older"}
        </button>
      ) : null}
    </div>
  );
}
