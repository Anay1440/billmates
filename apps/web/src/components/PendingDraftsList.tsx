import { balanceColor } from "../common/BalanceText";
import { ExpenseIcon } from "../common/ExpenseIcon";
import { AlertTriangle, Clock, RefreshCw, Trash2 } from "lucide-react";
import { IconButton } from "../common/ActionButton";
import { formatMinorUnits } from "@billmates/core";
import type { PendingExpenseDraft } from "../offline/db";

export function PendingDraftsList({
  drafts,
  isOnline,
  syncing,
  onSyncNow,
  onRetryDraft,
  onEditDraft,
  onDiscardDraft,
}: {
  drafts: readonly PendingExpenseDraft[];
  isOnline: boolean;
  syncing: boolean;
  onSyncNow: () => void;
  onRetryDraft: (localId: string) => void;
  onEditDraft: (draft: PendingExpenseDraft) => void;
  onDiscardDraft: (localId: string) => void;
}) {
  if (drafts.length === 0) return null;

  const provisionalByCurrency = new Map<string, number>();
  for (const d of drafts) {
    if (d.displaySummary.provisionalNetMinor !== 0) {
      provisionalByCurrency.set(
        d.displaySummary.currency,
        (provisionalByCurrency.get(d.displaySummary.currency) ?? 0) +
          d.displaySummary.provisionalNetMinor,
      );
    }
  }

  return (
    <section
      aria-label="Pending offline sync"
      className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">Pending sync ({drafts.length})</h2>
          <p className="text-xs text-[var(--bm-text-muted)]">
            Provisional offline drafts kept separate from confirmed ledger
            balances.
            {Array.from(provisionalByCurrency, ([code, net], index) => (
              <span key={code}>
                {index === 0 ? " Provisional effect: " : " · "}
                <span className={net === 0 ? undefined : balanceColor(net < 0)}>
                  {net > 0 ? "+" : net < 0 ? "-" : ""}
                  {formatMinorUnits(Math.abs(net), code)}
                </span>
              </span>
            ))}
          </p>
        </div>
        {isOnline && drafts.some((d) => d.status === "pending") ? (
          <button
            type="button"
            disabled={syncing}
            onClick={onSyncNow}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              size={12}
              className={syncing ? "animate-spin" : ""}
              aria-hidden="true"
            />
            <span>{syncing ? "Syncing…" : "Sync now"}</span>
          </button>
        ) : null}
      </div>

      <ul className="divide-y divide-[var(--bm-border)]">
        {drafts.map((draft) => {
          const isReview = draft.status === "needs_review";
          const net = draft.displaySummary.provisionalNetMinor;
          return (
            <li
              key={draft.localId}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <ExpenseIcon
                    compact
                    description={draft.displaySummary.description}
                    category={draft.payload.category}
                  />
                  <span className="font-bold wrap-anywhere">
                    {draft.displaySummary.description}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      isReview
                        ? "bg-[var(--bm-surface-subtle)] text-[var(--bm-negative)]"
                        : "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                    }`}
                  >
                    {isReview ? (
                      <>
                        <AlertTriangle size={11} aria-hidden="true" />
                        <span>Needs review</span>
                      </>
                    ) : (
                      <>
                        <Clock size={11} aria-hidden="true" />
                        <span>
                          {draft.status === "syncing"
                            ? "Syncing…"
                            : "Pending sync"}
                        </span>
                      </>
                    )}
                  </span>
                </div>
                <div className="mt-0.5 text-[var(--bm-text-muted)]">
                  {draft.displaySummary.groupName ??
                    (draft.displaySummary.scopeType === "personal"
                      ? "Personal"
                      : "Non-group")}{" "}
                  ·{" "}
                  {formatMinorUnits(
                    draft.displaySummary.amountMinor,
                    draft.displaySummary.currency,
                  )}
                  {draft.attachments.length > 0
                    ? ` · ${draft.attachments.length} receipt(s)`
                    : ""}
                  {net !== 0 && (
                    <>
                      {` · Provisional ${net > 0 ? "owed to you" : "you owe"} `}
                      <span className={balanceColor(net < 0)}>
                        {formatMinorUnits(Math.abs(net), draft.displaySummary.currency)}
                      </span>
                    </>
                  )}
                </div>
                {draft.lastError ? (
                  <p className="mt-1 text-[var(--bm-negative)]">
                    {draft.lastError}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isReview ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onEditDraft(draft)}
                      className="rounded-lg border border-[var(--bm-border)] px-2.5 py-1 font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                    >
                      Edit
                    </button>
                    {isOnline ? (
                      <button
                        type="button"
                        onClick={() => onRetryDraft(draft.localId)}
                        className="rounded-lg bg-[var(--bm-accent-soft)] px-2.5 py-1 font-semibold text-[var(--bm-accent)] cursor-pointer"
                      >
                        Retry
                      </button>
                    ) : null}
                  </>
                ) : null}
                <IconButton
                  label={`Discard ${draft.displaySummary.description}`}
                  icon={Trash2}
                  size={14}
                  variant="danger"
                  onClick={() => onDiscardDraft(draft.localId)}
                  className="h-8 w-8 rounded-lg"
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
