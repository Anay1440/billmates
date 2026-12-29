import { formatMinorUnits } from "@billmates/core";
import type { ExpenseRevision } from "@billmates/schemas";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import {
  computeRevisionDiff,
  type RevisionDiff,
  type RevisionItemChange,
  type RevisionParticipantChange,
} from "../utils/revisionDiff";
import type { ExpenseDetailModalModel } from "./useExpenseDetailModalModel";

function formatParticipantAmounts(
  paid: number | null,
  share: number | null,
  currency: string,
): string {
  const parts: string[] = [];
  if (paid !== null && paid > 0) parts.push(`paid ${formatMinorUnits(paid, currency)}`);
  if (share !== null) parts.push(`share ${formatMinorUnits(share, currency)}`);
  return parts.join(", ");
}

function ParticipantChangeRow({
  change,
  label,
}: {
  change: RevisionParticipantChange;
  label: string;
}) {
  return (
    <li className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
      <span className="font-medium wrap-anywhere">
        {label}
        {change.kind === "added" ? (
          <span className="ml-1.5 rounded bg-[var(--bm-surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--bm-positive)]">
            Added
          </span>
        ) : change.kind === "removed" ? (
          <span className="ml-1.5 rounded bg-[var(--bm-surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--bm-negative)]">
            Removed
          </span>
        ) : null}
      </span>
      <span className="tabular-nums text-[var(--bm-text-muted)]">
        {change.kind === "added" ? (
          <span className="text-[var(--bm-text)]">
            {formatParticipantAmounts(change.paidAfter, change.shareAfter, change.currencyAfter)}
          </span>
        ) : change.kind === "removed" ? (
          <span className="line-through">
            {formatParticipantAmounts(change.paidBefore, change.shareBefore, change.currencyBefore)}
          </span>
        ) : (
          <>
            <span className="line-through">
              {formatParticipantAmounts(change.paidBefore, change.shareBefore, change.currencyBefore)}
            </span>
            {" → "}
            <span className="text-[var(--bm-text)]">
              {formatParticipantAmounts(change.paidAfter, change.shareAfter, change.currencyAfter)}
            </span>
          </>
        )}
      </span>
    </li>
  );
}

function ItemChangeRow({ change }: { change: RevisionItemChange }) {
  return (
    <li className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
      <span className="font-medium wrap-anywhere">
        {change.description}
        {change.kind === "added" ? (
          <span className="ml-1.5 rounded bg-[var(--bm-surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--bm-positive)]">
            Added
          </span>
        ) : change.kind === "removed" ? (
          <span className="ml-1.5 rounded bg-[var(--bm-surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--bm-negative)]">
            Removed
          </span>
        ) : null}
      </span>
      <span className="tabular-nums text-[var(--bm-text-muted)]">
        {change.kind === "added" && change.amountAfter !== null ? (
          <span className="text-[var(--bm-text)]">
            {formatMinorUnits(change.amountAfter, change.currencyAfter)}
          </span>
        ) : change.kind === "removed" && change.amountBefore !== null ? (
          <span className="line-through">
            {formatMinorUnits(change.amountBefore, change.currencyBefore)}
          </span>
        ) : (
          <>
            {change.amountBefore !== null && change.amountAfter !== null ? (
              change.amountBefore !== change.amountAfter ||
              change.currencyBefore !== change.currencyAfter ? (
                <>
                  <span className="line-through">
                    {formatMinorUnits(change.amountBefore, change.currencyBefore)}
                  </span>
                  {" → "}
                  <span className="text-[var(--bm-text)]">
                    {formatMinorUnits(change.amountAfter, change.currencyAfter)}
                  </span>
                </>
              ) : (
                <span>{formatMinorUnits(change.amountAfter, change.currencyAfter)}</span>
              )
            ) : null}
            {change.participantsChanged ? " · split changed" : null}
          </>
        )}
      </span>
    </li>
  );
}

function RevisionSummaryLine({ rev, diff }: { rev: ExpenseRevision; diff: RevisionDiff }) {
  if (diff.isInitial) {
    return (
      <div className="mt-1 text-[var(--bm-text-muted)]">
        {rev.after.description} · {formatMinorUnits(rev.after.totalMinor, rev.after.currency)}
      </div>
    );
  }
  if (diff.isDelete && rev.before) {
    return (
      <div className="mt-1 text-[var(--bm-negative)]">
        Deleted {rev.before.description} · {formatMinorUnits(rev.before.totalMinor, rev.before.currency)} reversed
      </div>
    );
  }
  if (diff.changedLabels.length > 0) {
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className="text-[var(--bm-text-muted)]">Changed:</span>
        {diff.changedLabels.map((label) => (
          <span
            key={label}
            className="rounded-md bg-[var(--bm-surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--bm-text)]"
          >
            {label}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="mt-1 text-[var(--bm-text-muted)]">
      {rev.after.description} · {formatMinorUnits(rev.after.totalMinor, rev.after.currency)}
    </div>
  );
}

function RevisionDetails({
  diff,
  personLabelCapital,
}: {
  diff: RevisionDiff;
  personLabelCapital: (personId: string, name: string) => string;
}) {
  if (!diff.hasAnyChange) {
    return (
      <p className="text-[var(--bm-text-muted)]">No field differences recorded for this revision.</p>
    );
  }
  return (
    <div className="space-y-3">
      {diff.fields.length > 0 ? (
        <dl className="space-y-1.5">
          {diff.fields.map((change) => (
            <div
              key={change.field}
              className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3"
            >
              <dt className="shrink-0 font-medium text-[var(--bm-text-muted)]">{change.field}</dt>
              <dd className="min-w-0 break-words sm:text-right tabular-nums">
                {change.kind === "added" ? (
                  <span className="text-[var(--bm-text)]">{change.after}</span>
                ) : (
                  <>
                    <span className="text-[var(--bm-text-muted)] line-through">{change.before}</span>
                    {" → "}
                    <span className="font-medium text-[var(--bm-text)]">{change.after}</span>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {diff.participants.length > 0 ? (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--bm-text-muted)]">
            {diff.isInitial ? "Participants" : diff.isDelete ? "Reversed balances" : "Participants changed"}
          </div>
          <ul className="space-y-1">
            {diff.participants.map((p) => (
              <ParticipantChangeRow
                key={p.personId}
                change={p}
                label={personLabelCapital(p.personId, p.displayName)}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {diff.items.length > 0 ? (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--bm-text-muted)]">
            Items changed
          </div>
          <ul className="space-y-1">
            {diff.items.map((item, idx) => (
              <ItemChangeRow key={`${item.description}_${idx}`} change={item} />
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ExpenseHistory({ model }: { model: ExpenseDetailModalModel }) {
  const { revisions, revisionsLoading, personLabelCapital } = model;
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());

  function toggle(revisionId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(revisionId)) next.delete(revisionId);
      else next.add(revisionId);
      return next;
    });
  }

  return (
    <>
      {revisionsLoading ? (
        <p className="text-xs text-[var(--bm-text-muted)]">Loading history…</p>
      ) : revisions.length === 0 ? (
        <p className="text-xs text-[var(--bm-text-muted)]">No revisions visible.</p>
      ) : (
        <ul className="space-y-2">
          {revisions.map((rev) => {
            const diff = computeRevisionDiff(rev);
            const expanded = expandedIds.has(rev.revisionId);
            const detailsId = `rev-details-${rev.revisionId}`;
            return (
              <li
                key={rev.revisionId}
                className="overflow-hidden rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] text-xs"
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={detailsId}
                  onClick={() => toggle(rev.revisionId)}
                  className="flex w-full items-start gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--bm-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bm-accent)] cursor-pointer"
                >
                  <span className="mt-0.5 shrink-0 text-[var(--bm-text-muted)]" aria-hidden="true">
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-semibold">
                      <span className="wrap-anywhere">
                        v{rev.version} · {rev.summary}
                      </span>
                      <span className="shrink-0 font-normal text-[var(--bm-text-muted)]">
                        {new Date(rev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <RevisionSummaryLine rev={rev} diff={diff} />
                  </div>
                </button>
                {expanded ? (
                  <div
                    id={detailsId}
                    className="border-t border-[var(--bm-border)] bg-[var(--bm-surface-subtle)]/40 px-3.5 py-2.5"
                  >
                    <RevisionDetails diff={diff} personLabelCapital={personLabelCapital} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
