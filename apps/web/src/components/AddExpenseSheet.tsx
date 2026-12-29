import { ExpenseImpact } from "./ExpenseImpact";
import { formatMinorUnits } from "@billmates/core";
import { ArrowLeft, X } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import { ExpenseAllocation, SplitShortcut } from "./ExpenseAllocation";
import { ExpenseBasics } from "./ExpenseBasics";
import { ExpenseExtras } from "./ExpenseExtras";
import { ExpenseMetadata } from "./ExpenseMetadata";
import { ExpensePayers } from "./ExpensePayers";
import { ExpenseSharedWith } from "./ExpenseSharedWith";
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
    panelError,
    invalidSplit,
    handleSubmit,
    sections,
  } = model;
  const editingAllocation = panel === "Split" || panel === "Payers";
  const disableDone = editingAllocation && (Boolean(panelError) || membersLoading);
  const summaryError =
    panel === "Expense" && (amount.trim() || splitMethod === "itemized") ? splitError : null;
  return (
    <div
      ref={model.overlayRef}
      inert={!model.draftReady}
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
          editingSchedule ? "Edit recurring expense" : editingExpense ? "Edit expense" : "Add expense"
        }
        aria-describedby="add-expense-sheet-title"
        className="flex max-h-[min(94dvh,100%)] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--bm-border)] px-5 py-4">
          {panel !== "Expense" && (
            <button
              type="button"
              aria-label="Back to expense"
              className="bm-back"
              onClick={() => showPanel("Expense")}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <h2 id="add-expense-sheet-title" className="text-lg font-bold text-[var(--bm-text)]">
            {panel !== "Expense"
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
          onClickCapture={model.beginChange}
          onChangeCapture={model.beginChange}
          autoComplete="off"
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            if (panel !== "Expense") {
              event.preventDefault();
              if (disableDone) {
                return;
              }
              showPanel("Expense");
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
            {model.storageError && <p role="alert">{model.storageError}</p>}
            {panel === "Expense" && model.restored && (
              <div className="flex justify-between text-sm">
                <span>Draft restored</span>
                <button
                  type="button"
                  className="font-semibold text-[var(--bm-negative)] cursor-pointer"
                  onClick={() => void model.discardUnfinished()}
                >
                  Discard
                </button>
              </div>
            )}
            {model.draftReady && panel === "Expense" && <ExpenseBasics model={model} />}
            {panel === "SharedWith" && <ExpenseSharedWith model={model} />}
            {panel === "Details" && <ExpenseMetadata model={model} />}
            {panel === "Extras" && <ExpenseExtras model={model} />}
            {panel === "Payers" && <ExpensePayers model={model} />}
            {panel === "Split" && <ExpenseAllocation model={model} />}
          </div>
          {editingAllocation && <div data-arithmetic-bar="" className="shrink-0" />}
          {(panel !== "Payers" || model.multiPayer) && (
            <div className="relative shrink-0 border-t border-[var(--bm-border)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {!membersLoading && (panelError || summaryError) ? (
                <p role="alert" className="mb-2 text-sm font-medium text-[var(--bm-negative)]">
                  {panelError ?? splitError}
                </p>
              ) : editingAllocation && !membersLoading && model.paymentTotal ? (
                <AllocationStatus model={model} />
              ) : error ? (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
                >
                  {error}
                </div>
              ) : null}

              {panel === "Expense" && model.impact !== null && !membersLoading && (
                <ExpenseImpact compact net={model.impact} currency={model.currency} />
              )}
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
                      !model.draftReady ||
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
                <div className="flex gap-2" key="done">
                  {panel === "Split" && !membersLoading && <SplitShortcut model={model} />}
                  <button
                    type="submit"
                    disabled={disableDone}
                    className="bm-primary flex-1 justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

function AllocationStatus({ model }: { model: NonNullable<ReturnType<typeof useAddExpenseSheetModel>> }) {
  const { panel, paymentTotal, currency, allocation, splitMethod, splitLabel } = model;
  if (!paymentTotal) return null;
  const total = formatMinorUnits(paymentTotal, currency);
  let label = splitLabel;
  if (panel === "Payers") label = "Paid in full";
  else if (splitMethod === "percentage") label = "100% allocated";
  else if (splitMethod === "exact") label = "Fully allocated";
  else if (splitMethod === "shares" && allocation.ok) {
    const units = allocation.payload.weightedShares?.reduce((sum, row) => sum + row.weight, 0) ?? 0;
    label = Number(units.toFixed(6)) + (units === 1 ? " share" : " shares");
    if (units >= 1)
      label +=
        " · " +
        (Number.isInteger(paymentTotal / units) ? "" : "≈ ") +
        formatMinorUnits(Math.round(paymentTotal / units), currency) +
        " per share";
  }
  return (
    <output aria-live="polite" className="mb-3 flex items-center justify-between gap-2 text-sm font-medium">
      <span>{label}</span>
      <strong className="text-[var(--bm-accent)]">{total}</strong>
    </output>
  );
}
