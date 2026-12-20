import { Plus, Trash2 } from "lucide-react";
import { IconButton } from "../common/ActionButton";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpenseItems({ model }: { model: AddExpenseSheetModel }) {
  const {
    items,
    setItems,
    discountInput,
    setDiscountInput,
    taxInput,
    setTaxInput,
    tipInput,
    setTipInput,
    peoplePool,
    personLabel,
    addItemRow,
  } = model;
  return (
    <div className="space-y-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3 sm:p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold">Items</span>
        <IconButton
          label="Add item"
          icon={Plus}
          size={15}
          variant="soft"
          onClick={addItemRow}
          className="h-8 w-8 rounded-lg"
        />
      </div>

      {items.map((item, idx) => (
        <div
          key={item.key}
          className="space-y-2.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-3"
        >
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex">
            <input
              autoComplete="off"
              type="search"
              aria-label={`Item ${idx + 1} description`}
              value={item.description}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((row) => (row.key === item.key ? { ...row, description: e.target.value } : row)),
                )
              }
              placeholder={`Item ${idx + 1}`}
              className={`min-w-0 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-2 text-sm sm:flex-1 sm:py-1.5 sm:text-xs ${
                items.length > 1 ? "" : "col-span-2"
              }`}
            />
            <input
              autoComplete="off"
              type="search"
              inputMode="decimal"
              aria-label={`Item ${idx + 1} amount`}
              value={item.amount}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((row) => (row.key === item.key ? { ...row, amount: e.target.value } : row)),
                )
              }
              placeholder="Amount"
              className="col-span-2 min-w-0 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-2 text-sm font-semibold tabular-nums sm:w-24 sm:shrink-0 sm:py-1.5 sm:text-right sm:text-xs"
            />
            {items.length > 1 ? (
              <button
                type="button"
                aria-label={`Remove item ${idx + 1}`}
                onClick={() => setItems((prev) => prev.filter((row) => row.key !== item.key))}
                className="col-start-2 row-start-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface)] hover:text-[var(--bm-negative)] cursor-pointer sm:h-8 sm:w-8"
              >
                <Trash2 size={15} />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {peoplePool.map((person) => {
              const checked = item.participantIds.includes(person.personId);
              return (
                <button
                  key={person.personId}
                  type="button"
                  aria-pressed={checked}
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((row) => {
                        if (row.key !== item.key) return row;
                        const next = checked
                          ? row.participantIds.filter((id) => id !== person.personId)
                          : [...row.participantIds, person.personId];
                        return { ...row, participantIds: next };
                      }),
                    )
                  }
                  className={`rounded-full border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer sm:py-1 ${
                    checked
                      ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                      : "border-[var(--bm-border)] text-[var(--bm-text-muted)]"
                  }`}
                >
                  {personLabel(person.personId, person.displayName)}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="grid grid-cols-3 gap-2 pt-1">
        <div className="min-w-0">
          <label
            htmlFor="item-discount"
            className="block text-[11px] font-medium text-[var(--bm-text-muted)]"
          >
            Discount
          </label>
          <input
            autoComplete="off"
            id="item-discount"
            type="search"
            inputMode="decimal"
            value={discountInput}
            onChange={(e) => setDiscountInput(e.target.value)}
            className="mt-1 min-w-0 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-2 text-sm tabular-nums sm:py-1.5 sm:text-xs"
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="item-tax" className="block text-[11px] font-medium text-[var(--bm-text-muted)]">
            Tax
          </label>
          <input
            autoComplete="off"
            id="item-tax"
            type="search"
            inputMode="decimal"
            value={taxInput}
            onChange={(e) => setTaxInput(e.target.value)}
            className="mt-1 min-w-0 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-2 text-sm tabular-nums sm:py-1.5 sm:text-xs"
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="item-tip" className="block text-[11px] font-medium text-[var(--bm-text-muted)]">
            Tip
          </label>
          <input
            autoComplete="off"
            id="item-tip"
            type="search"
            inputMode="decimal"
            value={tipInput}
            onChange={(e) => setTipInput(e.target.value)}
            className="mt-1 min-w-0 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-2 text-sm tabular-nums sm:py-1.5 sm:text-xs"
          />
        </div>
      </div>
    </div>
  );
}
