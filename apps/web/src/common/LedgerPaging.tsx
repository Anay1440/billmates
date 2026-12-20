import { format, subDays } from "date-fns";
import { Spinner } from "./ActionButton";
import type { useLedgerHistory } from "./useLedgerHistory";

type History = ReturnType<typeof useLedgerHistory> & { isOnline: boolean };

export function LedgerPaging({ history }: { history: History }) {
  const {
    period,
    partial,
    periodEmpty,
    loading,
    loadingMore,
    loadError,
    isOnline,
    loadMore,
  } = history;
  if (loading || !period) return null;
  const start = format(new Date(period.since), "d MMM yyyy");
  const end = format(subDays(new Date(period.until), 1), "d MMM yyyy");
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      {loadError ? (
        <p role="alert">Could not load ledger entries. Try again.</p>
      ) : (
        <p role="status" className="text-xs text-[var(--bm-text-muted)]">
          {partial
            ? "Partial history for "
            : periodEmpty
              ? "No entries for "
              : "Loaded "}
          {start} – {end}
        </p>
      )}
      <button
        type="button"
        className="bm-back cursor-pointer disabled:opacity-50"
        disabled={loadingMore || !isOnline}
        aria-busy={loadingMore || undefined}
        onClick={() => void loadMore()}
      >
        {loadingMore && <Spinner size={14} />}
        {loadingMore
          ? "Loading…"
          : loadError
            ? "Retry"
            : partial
              ? "Load more in this period"
              : "Load previous 2 months"}
      </button>
    </div>
  );
}
