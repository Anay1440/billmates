import { formatMinorUnits } from "@billmates/core";
import { ArrowLeft, Copy, Edit3, Trash2, X } from "lucide-react";
import { balanceColor } from "../common/BalanceText";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { useAppShell } from "./AppShell";
import { ExpenseComments } from "./ExpenseComments";
import { ExpenseHistory } from "./ExpenseHistory";
import { ExpenseIcon } from "../common/ExpenseIcon";
import { ExpenseItemizedDetails } from "./ExpenseItemizedDetails";
import { ExpenseOverview } from "./ExpenseOverview";
import { ExpenseReceipts } from "./ExpenseReceipts";
import { useExpenseDetailModalModel } from "./useExpenseDetailModalModel";

export function ExpenseDetailModal(props: Parameters<typeof useExpenseDetailModalModel>[0]) {
  const model = useExpenseDetailModalModel(props);
  if (!model) return null;
  const {
    expense,
    onClose,
    confirmOpen,
    setConfirmOpen,
    deleting,
    deleteError,
    panel,
    setPanel,
    dialogRef,
    canModify,
    handleConfirmDelete,
  } = model;
  const { openAddExpense } = useAppShell();
  const showImpact =
    expense.status === "active" &&
    expense.scopeType !== "personal" &&
    expense.splitMethod !== "imported_net";
  const net = showImpact
    ? expense.participants
        .filter((p) => model.isSelf(p.personId))
        .reduce((sum, p) => sum + p.paidMinor - p.shareMinor, 0)
    : 0;
  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-detail-title"
          className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] shadow-xl"
        >
          <div className="shrink-0 px-6 pt-6 pb-4">
            {panel === "Overview" ? (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ExpenseIcon compact description={expense.description} category={expense.category} />
                    <h2 id="expense-detail-title" className="text-lg font-bold wrap-anywhere">
                      {expense.description}
                    </h2>
                    {expense.status === "deleted" ? (
                      <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2.5 py-0.5 text-xs font-semibold text-[var(--bm-negative)]">
                        Deleted
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="text-3xl font-bold tabular-nums">
                      {formatMinorUnits(expense.totalMinor, expense.currency)}
                    </span>
                    {showImpact && (
                      <span
                        className={`text-sm font-medium tabular-nums ${
                          net ? balanceColor(net < 0) : "text-[var(--bm-text-muted)]"
                        }`}
                      >
                        {net === 0
                          ? "No balance change"
                          : (net > 0 ? "You get back " : "You owe ") +
                            formatMinorUnits(Math.abs(net), expense.currency)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
                    {expense.groupName ?? (expense.scopeType === "personal" ? "Personal" : "Non-group")} ·{" "}
                    {expense.splitMethod === "imported_net"
                      ? "imported net entry"
                      : `${expense.splitMethod} split`}{" "}
                    · v{expense.version}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close expense details"
                  onClick={onClose}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  aria-label="Back to expense details"
                  onClick={() => setPanel("Overview")}
                  className="bm-back -ml-1 shrink-0 cursor-pointer"
                >
                  <ArrowLeft size={18} />
                </button>
                <h2 id="expense-detail-title" className="text-lg font-bold wrap-anywhere">
                  {panel === "Items"
                    ? "Items"
                    : panel === "History"
                      ? "Revision history"
                      : panel === "Discussion"
                        ? "Discussion"
                        : "Receipts"}
                </h2>
                <button
                  type="button"
                  aria-label="Close expense details"
                  onClick={onClose}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            )}
          </div>

          <div
            ref={dialogRef}
            className={
              "min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-6 space-y-5 " +
              (panel === "Overview" && canModify ? "pb-5" : "pb-[calc(1.5rem+env(safe-area-inset-bottom))]")
            }
          >
            {panel === "Overview" ? (
              <ExpenseOverview model={model} />
            ) : panel === "Items" ? (
              <ExpenseItemizedDetails model={model} />
            ) : panel === "History" ? (
              <ExpenseHistory model={model} />
            ) : panel === "Receipts" ? (
              <ExpenseComments model={model} />
            ) : (
              <ExpenseReceipts model={model} />
            )}
          </div>

          {panel === "Overview" && canModify ? (
            <div className="shrink-0 flex items-center gap-2 border-t border-[var(--bm-border)] px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                title="Delete"
                onClick={() => setConfirmOpen(true)}
                className="mr-auto inline-flex h-10 w-10 sm:h-9 sm:w-auto sm:px-3.5 items-center justify-center gap-1.5 rounded-xl border border-[var(--bm-negative)] text-sm font-semibold text-[var(--bm-negative)] transition-colors hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
              >
                <Trash2 size={15} aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Delete</span>
              </button>
              {expense.splitMethod !== "imported_net" && (
                <button
                  type="button"
                  title="Duplicate expense"
                  className="inline-flex h-10 w-10 sm:h-9 sm:w-auto sm:px-3.5 items-center justify-center gap-1.5 rounded-xl border border-[var(--bm-border)] text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                  onClick={() => {
                    onClose();
                    openAddExpense({
                      duplicateSource: expense,
                      groupId: expense.groupId,
                      scopeType: expense.scopeType,
                    });
                  }}
                >
                  <Copy size={15} aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Duplicate expense</span>
                </button>
              )}
              <button
                type="button"
                title="Edit expense"
                onClick={() => {
                  onClose();
                  model.onEdit(expense);
                }}
                className="inline-flex h-10 w-10 sm:h-9 sm:w-auto sm:px-3.5 items-center justify-center gap-1.5 rounded-xl bg-[var(--bm-accent)] text-sm font-semibold text-[var(--bm-on-accent)] transition-colors hover:bg-[var(--bm-accent-hover)] cursor-pointer"
              >
                <Edit3 size={15} aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Edit expense</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`Delete "${expense.description}"?`}
        description={`This soft-deletes "${expense.description}" (${formatMinorUnits(expense.totalMinor, expense.currency)}), preserves its revision history, and reverses its net and bilateral balance impact.`}
        confirmLabel="Delete expense"
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
