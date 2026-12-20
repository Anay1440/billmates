import { ArrowLeft, X } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import { ExpenseAllocation } from "./ExpenseAllocation";
import { ExpenseBasics } from "./ExpenseBasics";
import { ExpenseExtras } from "./ExpenseExtras";
import { ExpenseMetadata } from "./ExpenseMetadata";
import { ExpensePayers } from "./ExpensePayers";
import { useAddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function AddExpenseSheet(props: Parameters<typeof useAddExpenseSheetModel>[0]) {
  const model = useAddExpenseSheetModel(props);
  if (!model) return null;
  const {
    groups,
    editingExpense,
    editingSchedule,
    onClose,
    panel,
    bodyRef,
    showPanel,
    scopeType,
    description,
    amount,
    membersLoading,
    splitMethod,
    submitting,
    error,
    activeGroup,
    splitError,
    invalidSplit,
    handleSubmit,
    sections,
  } = model;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          editingSchedule
            ? "Edit recurring expense"
            : editingExpense
              ? "Edit expense"
              : "Add expense"
        }
        aria-describedby="add-expense-sheet-title"

        className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--bm-border)] px-5 py-4">
          {panel !== "Expense" && (
            <button
              type="button"
              aria-label={panel === "SplitMethod" ? "Back to payers & split" : "Back to expense"}
              className="bm-back"
              onClick={() => showPanel(panel === "SplitMethod" ? "Split" : "Expense")}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <h2 id="add-expense-sheet-title" className="text-lg font-bold text-[var(--bm-text)]">
            {panel === "SplitMethod"
              ? "Split method"
              : panel !== "Expense"
                ? sections.find((s) => s.name === panel)?.label
                : editingSchedule
                  ? "Edit recurring expense"
                  : editingExpense
                    ? "Edit expense"
                    : "Add expense"}
          </h2>

          <button
            type="button"
            aria-label="Close add expense"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--bm-border)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form
          autoComplete="off"
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            if (panel !== "Expense") {
              event.preventDefault();
              if ((panel === "Split" || panel === "SplitMethod") && (invalidSplit || membersLoading)) {
                return;
              }
              showPanel(panel === "SplitMethod" ? "Split" : "Expense");
              return;
            }
            void handleSubmit(event);
          }}
        >
          <div
            ref={bodyRef}
            tabIndex={-1}
            aria-label={panel}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain touch-pan-y p-5 outline-none"
          >
            {panel === "Expense" && <ExpenseBasics model={model} />}
            {panel === "Details" && <ExpenseMetadata model={model} />}
            {panel === "Extras" && <ExpenseExtras model={model} />}
            {panel === "Split" && <ExpensePayers model={model} />}
            {panel === "SplitMethod" && <ExpenseAllocation model={model} />}
          </div>
          <div className="shrink-0 border-t border-[var(--bm-border)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {!membersLoading &&
            splitError &&
            (panel === "Split" ||
              panel === "SplitMethod" ||
              (panel === "Expense" && (amount.trim() !== "" || splitMethod === "itemized"))) ? (
              <p role="alert" className="mb-2 text-sm font-medium text-[var(--bm-negative)]">
                {splitError}
              </p>
            ) : error ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
              >
                {error}
              </div>
            ) : null}

            {panel === "Expense" ? (
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[var(--bm-border)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    invalidSplit ||
                    !description.trim() ||
                    membersLoading ||
                    Boolean(activeGroup?.archived) ||
                    (scopeType === "group" && !editingExpense && !editingSchedule && groups.length === 0)
                  }
                  aria-busy={submitting || undefined}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  style={{
                    backgroundColor: "var(--bm-accent)",
                    color: "var(--bm-on-accent)",
                  }}
                >
                  {submitting ? <Spinner size={14} /> : null}
                  <span>
                    {submitting
                      ? "Saving…"
                      : editingExpense || editingSchedule
                        ? "Save changes"
                        : "Save expense"}
                  </span>
                </button>
              </div>
            ) : (
              <button
                key="done"
                type="submit"
                disabled={(panel === "Split" || panel === "SplitMethod") && (invalidSplit || membersLoading)}
                className="bm-primary w-full justify-center disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Done
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
