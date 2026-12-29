import { SplitAmountInput } from "./SplitAmountInput";
import { UserRound, Users } from "lucide-react";
import { formatMinorUnits, calculateExpenseMinor } from "@billmates/core";
import { SelectionIndicator } from "../common/SelectionIndicator";
import { ExpensePeopleList } from "./ExpensePeopleList";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpensePayers({ model }: { model: AddExpenseSheetModel }) {
  const {
    multiPayer,
    setMultiPayer,
    payerId,
    setPayerId,
    showPanel,
    contributionsInput,
    setContributionsInput,
    personPicture,
  } = model;
  if (model.membersLoading) return <p>Loading people…</p>;
  if (model.hasMultipleStandaloneFriends)
    return <p className="text-sm">Only you can pay when splitting with multiple friends outside a group.</p>;
  return (
    <>
      {(model.peoplePool.length > 1 || multiPayer) && (
        <div
          role="group"
          aria-label="Number of payers"
          className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-1"
        >
          {[
            { multiple: false, label: "One payer", Icon: UserRound },
            { multiple: true, label: "Multiple payers", Icon: Users },
          ].map(({ multiple, label, Icon }) => (
            <button
              key={label}
              type="button"
              aria-pressed={multiPayer === multiple}
              onClick={() => setMultiPayer(multiple)}
              className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-1 text-sm font-semibold text-[var(--bm-text-muted)] transition-colors hover:bg-[var(--bm-surface-subtle)] aria-pressed:bg-[var(--bm-accent)] aria-pressed:text-[var(--bm-on-accent)] aria-pressed:shadow-sm"
            >
              <Icon aria-hidden="true" size={17} className="shrink-0" />
              {label}
            </button>
          ))}
        </div>
      )}
      <ExpensePeopleList
        key={String(multiPayer)}
        model={model}
        included={
          multiPayer
            ? (id) => (calculateExpenseMinor(contributionsInput[id] ?? "", model.currency) ?? 0) > 0
            : undefined
        }
      >
        {(person, label) => {
          const id = person.personId;
          const identity = (
            <span className="flex min-w-0 flex-1 items-center gap-2 wrap-anywhere">
              {personPicture(person)}
              {label}
            </span>
          );
          return multiPayer ? (
            <div className="flex flex-wrap items-center gap-2 p-3">
              {identity}
              <span className="bm-input-shell flex items-center gap-1 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3 py-2">
                <span className="text-[var(--bm-text-muted)]">
                  {model.currencyDef?.symbol ?? model.currency}
                </span>
                <SplitAmountInput
                  label={"Paid by " + label}
                  value={contributionsInput[id] ?? ""}
                  currency={model.currency}
                  change={(v) => setContributionsInput((prev) => ({ ...prev, [id]: v }))}
                  className="w-20 bg-transparent text-right text-base font-semibold tabular-nums"
                />
              </span>
            </div>
          ) : (
            <button
              type="button"
              aria-label={label}
              aria-description={
                id === payerId && model.paymentTotal
                  ? formatMinorUnits(model.paymentTotal, model.currency)
                  : undefined
              }
              aria-pressed={id === payerId}
              onClick={() => {
                setPayerId(id);
                showPanel("Expense");
              }}
              className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--bm-surface-subtle)] aria-pressed:bg-[var(--bm-accent-soft)] aria-pressed:font-semibold"
            >
              {identity}
              {id === payerId && model.paymentTotal && (
                <span className="shrink-0 text-[var(--bm-accent)] tabular-nums">
                  {formatMinorUnits(model.paymentTotal, model.currency)}
                </span>
              )}
              <SelectionIndicator checked={id === payerId} shape="radio" />
            </button>
          );
        }}
      </ExpensePeopleList>
    </>
  );
}
