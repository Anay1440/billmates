import { formatMinorUnits } from "@billmates/core";
import type { ExpenseDetailModalModel } from "./useExpenseDetailModalModel";

export function ExpenseHistory({ model }: { model: ExpenseDetailModalModel }) {
  const { revisions, revisionsLoading } = model;
  return (
    <>
      {revisionsLoading ? (
        <p className="text-xs text-[var(--bm-text-muted)]">Loading history…</p>
      ) : revisions.length === 0 ? (
        <p className="text-xs text-[var(--bm-text-muted)]">No revisions visible.</p>
      ) : (
        <ul className="space-y-2">
          {revisions.map((rev) => (
            <li
              key={rev.revisionId}
              className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>
                  v{rev.version} · {rev.summary}
                </span>
                <span className="text-[var(--bm-text-muted)]">
                  {new Date(rev.createdAt).toLocaleString()}
                </span>
              </div>
              {rev.before ? (
                <div className="mt-1 text-[var(--bm-text-muted)]">
                  Before: {rev.before.description} ·{" "}
                  {formatMinorUnits(rev.before.totalMinor, rev.before.currency)} → After:{" "}
                  {rev.after.description} · {formatMinorUnits(rev.after.totalMinor, rev.after.currency)}
                </div>
              ) : (
                <div className="mt-1 text-[var(--bm-text-muted)]">
                  {rev.after.description} · {formatMinorUnits(rev.after.totalMinor, rev.after.currency)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
