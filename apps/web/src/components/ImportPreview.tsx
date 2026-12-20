import { formatMinorUnits } from "@billmates/core";
import { FileSpreadsheet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { balanceColor } from "../common/BalanceText";
import { useAppShell } from "./AppShell";
import { Spinner } from "../common/ActionButton";
import { FORMAT_LABELS } from "./GroupMigrationModalShared";
import { ImportSetup } from "./ImportSetup";
import type { GroupMigrationModalModel } from "./useGroupMigrationModalModel";

export function ImportPreview({ model }: { model: GroupMigrationModalModel }) {
  const { group, isActiveMember, preview, busy, reviewing, editSetup, fileName, handleCommitImport } = model;
  const { account } = useAppShell();
  const viewerIds = new Set([account.uid, ...account.claimedGuestIds]);
  const [visible, setVisible] = useState({
    held: true,
    invalid: true,
    skipped: true,
    ready: false,
  });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [reviewing]);
  if (!preview) return null;
  const rows = reviewing ? preview.rows.filter((row) => visible[row.status]) : [];
  const canEdit = preview.format === "splitwise_csv" || model.participants.length > 0;
  const ready = preview.counts.ready;
  return (
    <section className="min-w-0 space-y-4">
      <div className="flex items-center gap-3">
        <span className="rounded-xl bg-[var(--bm-accent-soft)] p-2.5 text-[var(--bm-accent)]">
          <FileSpreadsheet size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 ref={heading} tabIndex={-1} className="text-base font-bold tracking-tight outline-none">
            {reviewing ? "Review rows" : "Import settings"}
          </h3>
          <p className="truncate text-xs text-[var(--bm-text-muted)]" title={fileName}>
            {FORMAT_LABELS[preview.format]} · {fileName}
          </p>
        </div>
        {reviewing && canEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={editSetup}
            className="min-h-11 cursor-pointer text-xs font-semibold text-[var(--bm-accent)]"
          >
            Edit settings
          </button>
        )}
      </div>
      {!reviewing ? (
        <ImportSetup model={model} />
      ) : (
        <>
          {preview.projectedBalances.some((b) => b.netMinor !== 0) ? (
            <details className="rounded-xl bg-[var(--bm-surface-subtle)] px-3">
              <summary className="cursor-pointer py-3 text-sm font-semibold">
                Projected balance changes
              </summary>
              <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto pb-3 [overflow-wrap:anywhere]">
                {preview.projectedBalances
                  .filter((b) => b.netMinor !== 0)
                  .map((b) => (
                    <span
                      key={`${b.currency}-${b.personId}`}
                      className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1 text-xs"
                    >
                      {b.displayName}:{" "}
                      <strong className={balanceColor(b.netMinor < 0 && viewerIds.has(b.personId))}>
                        {b.netMinor > 0 ? "+" : "-"}
                        {formatMinorUnits(Math.abs(b.netMinor), b.currency)}
                      </strong>
                    </span>
                  ))}
              </div>
            </details>
          ) : null}

          {preview.unresolvedParticipants.length > 0 && (
            <p className="text-xs [overflow-wrap:anywhere] text-[var(--bm-negative)]">
              Unmatched: {preview.unresolvedParticipants.map((p) => p.rawName).join(", ")}. Edit settings to
              match people.
            </p>
          )}
          <div role="group" aria-label="Show rows" className="grid grid-cols-4 gap-1.5">
            {(["ready", "held", "invalid", "skipped"] as const).map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={visible[status]}
                onClick={() => setVisible((prev) => ({ ...prev, [status]: !prev[status] }))}
                className="flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border border-[var(--bm-border)] text-[11px] font-medium capitalize text-[var(--bm-text-muted)] aria-pressed:border-[var(--bm-accent)] aria-pressed:bg-[var(--bm-accent-soft)] aria-pressed:text-[var(--bm-accent)] sm:flex-row sm:gap-2 sm:text-sm"
              >
                {status} <span className="text-base font-bold tabular-nums">{preview.counts[status]}</span>
              </button>
            ))}
          </div>
          {preview.counts.duplicates > 0 && (
            <p className="text-xs text-[var(--bm-negative)]">
              Possible duplicates: {preview.counts.duplicates}
            </p>
          )}
          {rows.length > 0 ? (
            <ul className="max-h-[40dvh] divide-y divide-[var(--bm-border)] overflow-y-auto rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)]">
              {rows.map((row) => (
                <li key={row.rowId} className="px-3.5 py-2.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 [overflow-wrap:anywhere] font-semibold">
                      #{row.rowNumber} · {row.description}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {row.amountMinor !== null && row.currency ? (
                        <span className="font-bold">{formatMinorUnits(row.amountMinor, row.currency)}</span>
                      ) : null}
                      <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold">
                        {row.kind === "imported_net" && row.status === "ready"
                          ? "imported net"
                          : row.status === "ready"
                            ? row.kind
                            : row.status}
                      </span>
                      {row.duplicateCandidate ? (
                        <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-negative)]">
                          duplicate
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {row.issues.map((issue, idx) => (
                    <div key={`${row.rowId}_iss_${idx}`} className="text-[11px] text-[var(--bm-text-muted)]">
                      {issue.message}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="text-xs text-[var(--bm-text-muted)]">
              {preview.counts.ready === preview.rows.length && preview.rows.length > 0
                ? "All rows are ready. Select Ready to review them."
                : "No rows match the selected filters."}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--bm-border)] pt-4">
            <p className="text-xs text-[var(--bm-text-muted)]">Filters only change the preview.</p>
            <button
              type="button"
              disabled={busy || group.archived || !isActiveMember || !ready}
              aria-busy={busy}
              onClick={() => void handleCommitImport()}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--bm-accent)] px-5 text-sm font-semibold text-[var(--bm-on-accent)] disabled:opacity-50 sm:w-auto"
            >
              {busy && <Spinner size={14} />} Import {ready} ready {ready === 1 ? "row" : "rows"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
