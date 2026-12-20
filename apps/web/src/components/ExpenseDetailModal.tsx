import { formatMinorUnits } from "@billmates/core";
import { ArrowLeft, X } from "lucide-react";
import { ConfirmDialog } from "../common/ConfirmDialog";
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
    handleConfirmDelete,
  } = model;
  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-detail-title"
          className="max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain touch-pan-y rounded-t-2xl sm:rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-xl space-y-5"
        >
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
                <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
                  {expense.groupName ?? (expense.scopeType === "personal" ? "Personal" : "Non-group")} ·{" "}
                  {formatMinorUnits(expense.totalMinor, expense.currency)} ·{" "}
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
