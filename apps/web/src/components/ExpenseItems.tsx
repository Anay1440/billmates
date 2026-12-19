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
    addItemRow,
  } = model;
  return (
    <div className="space-y-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold">Line items</span>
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
          className="space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-3"
        >
          <div className="flex items-center gap-2">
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
              className="flex-1 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-1.5 text-xs"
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
              placeholder="100"
              className="w-24 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-1.5 text-right text-xs font-semibold"
            />
            {items.length > 1 ? (
              <button
                type="button"
                aria-label={`Remove item ${idx + 1}`}
                onClick={() => setItems((prev) => prev.filter((row) => row.key !== item.key))}
                className="text-[var(--bm-text-muted)] hover:text-[var(--bm-negative)] cursor-pointer"
              >
                <Trash2 size={14} />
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
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    checked
                      ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                      : "border-[var(--bm-border)] text-[var(--bm-text-muted)]"
                  }`}
                >
                  {person.displayName}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="grid grid-cols-3 gap-2 pt-1">
        <div>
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
            className="mt-1 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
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
            className="mt-1 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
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
            className="mt-1 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1.5 text-xs"
          />
        </div>
      </div>
    </div>
  );
}
