import { useState } from "react";
import { Copy, Plus, Trash2, ChevronDown } from "lucide-react";
import { formatMinorUnits, lineTotalMinor, adjustmentMinor, splitEqually } from "@billmates/core";
import { type DraftItem } from "../common/AddExpenseSheetShared";
import { createUuid } from "../common/retryKey";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

const input =
  "min-w-0 w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-2 text-sm";
const button =
  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3 text-xs font-semibold text-[var(--bm-accent)]";
export function ExpenseItems({ model: m }: { model: AddExpenseSheetModel }) {
  const { items, setItems, peoplePool, currency, prepared } = m;
  const [collapsed, collapse] = useState<string[]>([]);
  const ids = peoplePool.map((p) => p.personId);
  const names = new Map(peoplePool.map((p) => [p.personId, m.personLabel(p.personId, p.displayName)]));
  const money = (minor: number) => formatMinorUnits(minor, currency);
  function update(key: string, patch: Partial<DraftItem>) {
    setItems((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }
  function add(copy?: DraftItem) {
    const row = copy
      ? { ...copy, participantIds: [...copy.participantIds] }
      : {
          description: "",
          amount: "",
          participantIds: ids,
        };
    setItems((rows) => [...rows, { ...row, key: createUuid() }]);
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Items</h3>
        <button type="button" className={button} disabled={items.length >= 50} onClick={() => add()}>
          <Plus size={15} />
          Add item
        </button>
      </div>
      {items.map((item, i) => {
        const label = "Item " + (i + 1);
        const total = lineTotalMinor(item.amount, item.quantity ?? "1", currency);
        const closed = collapsed.includes(item.key) && total !== null && item.participantIds.length > 0;
        const all = item.participantIds.length === ids.length;
        return (
          <div
            key={item.key}
            className="space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3"
          >
            <div className="flex items-center gap-1">
              <button
                className="flex min-h-10 min-w-0 flex-1 items-center gap-1 text-left text-sm font-semibold"
                type="button"
                aria-expanded={!closed}
                aria-label={(closed ? "Expand " : "Collapse ") + label}
                disabled={total === null || !item.participantIds.length}
                onClick={() =>
                  collapse(closed ? collapsed.filter((k) => k !== item.key) : [...collapsed, item.key])
                }
              >
                <ChevronDown size={16} className={closed ? "-rotate-90" : ""} />
                <span className="flex-1 truncate">
                  {closed && item.description ? item.description : label}
                </span>
                {total !== null && <span>{money(total)}</span>}
              </button>
              <button
                type="button"
                className="grid size-10 place-items-center"
                aria-label={"Duplicate item " + (i + 1)}
                disabled={items.length >= 50}
                onClick={() => add(item)}
              >
                <Copy size={16} />
              </button>
              {items.length > 1 && (
                <button
                  type="button"
                  className="grid size-10 place-items-center"
                  aria-label={"Remove item " + (i + 1)}
                  onClick={() => setItems(items.filter((r) => r.key !== item.key))}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
            {closed ? (
              <p className="text-xs text-[var(--bm-text-muted)]">
                {item.participantIds.map((id) => names.get(id)).join(", ")}
              </p>
            ) : (
              <>
                <input
                  type="search"
                  autoComplete="off"
                  className={input}
                  aria-label={label + " description"}
                  placeholder="Item name"
                  maxLength={120}
                  value={item.description}
                  onChange={(e) => update(item.key, { description: e.target.value })}
                />
                <div className="grid grid-cols-[5rem_1fr] gap-2 text-xs">
                  <label>
                    Quantity
                    <input
                      type="search"
                      autoComplete="off"
                      className={input}
                      inputMode="numeric"
                      aria-label={label + " quantity"}
                      value={item.quantity ?? "1"}
                      onChange={(e) => update(item.key, { quantity: e.target.value })}
                    />
                  </label>
                  <label>
                    Unit price
                    <input
                      type="search"
                      autoComplete="off"
                      className={input}
                      inputMode="decimal"
                      aria-label={label + " amount"}
                      placeholder="0"
                      value={item.amount}
                      onChange={(e) => update(item.key, { amount: e.target.value })}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    className={button}
                    onClick={() => update(item.key, { participantIds: all ? [] : ids })}
                  >
                    {all ? "Clear all" : "Everyone"}
                  </button>
                  {ids.map((id) => {
                    const checked = item.participantIds.includes(id);
                    return (
                      <button
                        type="button"
                        key={id}
                        aria-pressed={checked}
                        className={
                          button +
                          " aria-pressed:bg-[var(--bm-accent-soft)] aria-pressed:border-[var(--bm-accent)]"
                        }
                        onClick={() =>
                          update(item.key, {
                            participantIds: checked
                              ? item.participantIds.filter((p) => p !== id)
                              : [...item.participantIds, id],
                          })
                        }
                      >
                        {names.get(id)}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="space-y-2 rounded-xl bg-[var(--bm-surface)] p-3 text-sm">
        <div className="flex justify-between font-semibold">
          <span>Subtotal</span>
          {money(prepared.subtotal)}
        </div>
        {(
          [
            ["Discount", m.discountInput, m.setDiscountInput],
            ["Tax", m.taxInput, m.setTaxInput],
            ["Tip", m.tipInput, m.setTipInput],
          ] as const
        ).map(([name, value, set]) => {
          const percent = value.endsWith("%");
          const minor = adjustmentMinor(value, prepared.subtotal, currency);
          return (
            <div key={name} className="flex flex-wrap items-center gap-2">
              <span className="flex-1">
                {name}
                {percent && minor !== null && <small className="block">{money(minor)}</small>}
              </span>
              <input
                type="search"
                autoComplete="off"
                aria-label={name}
                className={input + " max-w-24 text-right"}
                inputMode="decimal"
                value={percent ? value.slice(0, -1) : value}
                onChange={(e) => set(e.target.value + (percent ? "%" : ""))}
              />
              <button
                type="button"
                className={button + " min-w-12"}
                aria-label={"Use percentage for " + name}
                aria-pressed={percent}
                onClick={() => set(percent ? value.slice(0, -1) : (value || "0") + "%")}
              >
                {percent ? "%" : (m.currencyDef?.symbol ?? currency)}
              </button>
            </div>
          );
        })}
      </div>
      {m.allocation.ok && (
        <div className="bm-directory divide-y divide-[var(--bm-border)] text-sm">
          {m.allocation.shares.map((share) => {
            let subtotal = 0;
            return (
              <details key={share.personId} className="p-3">
                <summary className="cursor-pointer font-semibold">
                  {names.get(share.personId)}
                  <span className="float-right">{money(share.shareMinor)}</span>
                </summary>
                {prepared.lines.map((row, index) => {
                  const at = row.participantIds.indexOf(share.personId);
                  if (at < 0) return null;
                  const parts = splitEqually(
                    lineTotalMinor(row.amount, "1", currency)!,
                    row.participantIds.length,
                  );
                  subtotal += parts[at]!;
                  return (
                    <div key={row.key} className="mt-2 flex justify-between gap-2 text-xs">
                      <span>{row.description || "Item " + (index + 1)}</span>
                      {money(parts[at]!)}
                    </div>
                  );
                })}
                {share.shareMinor !== subtotal && (
                  <div className="mt-2 flex justify-between gap-2 text-xs">
                    <span>Adjustments</span>
                    {money(share.shareMinor - subtotal)}
                  </div>
                )}
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
