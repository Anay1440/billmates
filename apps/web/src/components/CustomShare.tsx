import { RefreshCw } from "lucide-react";
import { SplitAmountInput } from "./SplitAmountInput";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";
import type { SplitRemainderSuggestion } from "../utils/splitRemainder";
import { scaleAmounts } from "../utils/expenseInputs";
const button =
  "inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2 text-xs font-semibold text-[var(--bm-accent)] aria-pressed:bg-[var(--bm-accent)] aria-pressed:text-[var(--bm-on-accent)]";
export function CustomShare({
  model: m,
  id,
  label,
  fill,
}: {
  model: AddExpenseSheetModel;
  id: string;
  label: string;
  fill: SplitRemainderSuggestion | null;
}) {
  const percent = m.splitMethod === "percentage";
  const value = (percent ? m.percentInput : m.exactInput)[id] ?? "";
  const setValues = percent ? m.setPercentInput : m.setExactInput;
  const update = (next: string) => setValues((prev) => ({ ...prev, [id]: next }));
  return (
    <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1.5">
      {fill && !value.trim() && (
        <button
          type="button"
          className={button}
          aria-label={"Fill remaining " + fill.displayValue + " for " + label}
          onClick={() => update(fill.inputValue)}
        >
          Fill {fill.displayValue}
        </button>
      )}
      <SplitAmountInput
        currency={m.currency}
        arithmetic={!percent}
        label={(percent ? "Percentage for " : "Exact share for ") + label}
        value={value}
        change={update}
        className="w-24 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2 py-2 text-right text-base font-semibold"
      />
      {percent && "%"}
    </div>
  );
}

export function CustomActions({ model: m }: { model: AddExpenseSheetModel }) {
  const percent = m.splitMethod === "percentage";
  const setValues = percent ? m.setPercentInput : m.setExactInput;
  const scaled = percent
    ? null
    : scaleAmounts(
        m.peoplePool.map((p) => p.personId),
        m.normalizedExact,
        m.paymentTotal,
        m.currency,
      );
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {scaled && (
        <button
          type="button"
          className={button}
          onClick={() => {
            setValues(scaled);
          }}
        >
          <RefreshCw size={14} />
          Scale proportionally
        </button>
      )}
      <button
        type="button"
        className={button}
        onClick={() => {
          setValues({});
        }}
      >
        Clear all values
      </button>
    </div>
  );
}
