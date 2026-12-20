import { formatMinorUnits } from "@billmates/core";
import type { RecurringExpenseRecord } from "@billmates/schemas";
import { Edit3, Trash2, X } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { ExpenseIcon } from "../common/ExpenseIcon";
import { useBackDismiss } from "../common/useBackDismiss";
import { useEscapeKey } from "../common/useEscapeKey";
import { formatFirebaseError, useAuth } from "../context/AuthContext";

function capitalize(word: string): string {
  return word.length > 0 ? word[0]!.toUpperCase() + word.slice(1) : word;
}

export function RecurringDetailModal({
  schedule,
  canManage,
  groupArchived,
  onClose,
  onEdit,
}: {
  schedule: RecurringExpenseRecord | null;
  canManage: boolean;
  groupArchived?: boolean;
  onClose: () => void;
  onEdit: (schedule: RecurringExpenseRecord) => void;
}) {
  const { deleteSchedule } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const open = Boolean(schedule);
  useBackDismiss(open && !confirmOpen, onClose);
  useEscapeKey(open && !confirmOpen, onClose);

  if (!schedule) return null;

  const readOnly = !canManage || Boolean(groupArchived);

  async function handleConfirmDelete() {
    if (!schedule || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteSchedule({ scheduleId: schedule.scheduleId });
      setConfirmOpen(false);
      onClose();
    } catch (err) {
      setDeleteError(formatFirebaseError(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !confirmOpen) onClose();
      }}
    >
      <div
        role="dialog"
        inert={confirmOpen}
        aria-modal="true"
        aria-label="Recurring expense details"
        className="w-full max-w-md rounded-t-3xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--bm-border)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <ExpenseIcon
              compact
              description={schedule.description}
              category={schedule.category}
            />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-[var(--bm-text)]">
                {schedule.description}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                  {capitalize(schedule.frequency)}
                </span>
                {schedule.status === "paused" ? (
                  <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                    Paused
                    {schedule.pausedReason ? ` (${schedule.pausedReason.replace("_", " ")})` : ""}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close recurring expense details"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--bm-border)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 p-5 text-sm">
          <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4">
            <div className="text-xs text-[var(--bm-text-muted)]">Amount</div>
            <div className="mt-0.5 text-2xl font-bold tracking-tight">
              {formatMinorUnits(schedule.amountMinor, schedule.currency)}
            </div>
          </div>

          <dl className="divide-y divide-[var(--bm-border)] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] text-xs">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--bm-text-muted)]">Frequency</dt>
              <dd className="font-semibold">{capitalize(schedule.frequency)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--bm-text-muted)]">Status</dt>
              <dd className="font-semibold">{capitalize(schedule.status)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--bm-text-muted)]">Posted</dt>
              <dd className="font-semibold">{schedule.postedCount} time(s)</dd>
            </div>
            {schedule.nextOccurrenceDate ? (
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="text-[var(--bm-text-muted)]">Next charge</dt>
                <dd className="font-semibold">{schedule.nextOccurrenceDate}</dd>
              </div>
            ) : null}
            {schedule.endDate ? (
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="text-[var(--bm-text-muted)]">Ends</dt>
                <dd className="font-semibold">{schedule.endDate}</dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--bm-text-muted)]">First date</dt>
              <dd className="font-semibold">
                {schedule.anchorDate} ({schedule.timeZone})
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--bm-text-muted)]">Category</dt>
              <dd className="font-semibold">{schedule.category || "General"}</dd>
            </div>
            {schedule.tags.length > 0 ? (
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="text-[var(--bm-text-muted)]">Tags</dt>
                <dd className="font-semibold">{schedule.tags.join(", ")}</dd>
              </div>
            ) : null}
          </dl>

          {!readOnly ? (
            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--bm-border)] pt-3">
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--bm-negative)] px-3.5 text-sm font-semibold text-[var(--bm-negative)] transition-colors hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = schedule;
                  onClose();
                  onEdit(target);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--bm-accent)] px-3.5 text-sm font-semibold text-[var(--bm-on-accent)] transition-colors hover:bg-[var(--bm-accent-hover)] cursor-pointer"
              >
                <Edit3 size={15} aria-hidden="true" />
                <span>Edit expense</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        role="dialog"
        open={confirmOpen}
        title={`Delete "${schedule.description}"?`}
        description="This removes the recurring schedule completely. Expenses that were already posted stay in the ledger."
        confirmLabel="Delete"
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) {
            setConfirmOpen(false);
            setDeleteError(null);
          }
        }}
      />
    </div>
  );
}
