import { formatMinorUnits } from "@billmates/core";
import { Equal, ListChecks, ListX, Minus, Plus } from "lucide-react";
import { SPLIT_METHOD_OPTIONS } from "../common/AddExpenseSheetShared";
import { SelectionIndicator } from "../common/SelectionIndicator";
import {
  distributeSplit,
  getExactSplitRemainder,
  getPercentageSplitRemainder,
  partialPercentageShares,
} from "../utils/splitRemainder";
import { CustomShare, CustomActions } from "./CustomShare";

import { ExpenseItems } from "./ExpenseItems";
import { ExpensePeopleList } from "./ExpensePeopleList";
import { TwoPersonPresets } from "./TwoPersonPresets";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

const shortcut =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 text-sm font-semibold text-[var(--bm-accent)] shadow-sm hover:bg-[var(--bm-accent-soft)]";
const action = "min-h-10 font-semibold text-[var(--bm-accent)] cursor-pointer";
const field =
  "text-base rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] py-2 text-center font-semibold";
const row = "flex w-full flex-wrap items-center gap-2 px-2.5 py-2.5 text-left";

export function ExpenseAllocation({ model: m }: { model: AddExpenseSheetModel }) {
  const {
    splitMethod: method,
    allocation,
    normalizedAmount: amount,
    currency,
    paymentTotal,
    peoplePool,
    orderedSelectedIds,
  } = m;
  const ids = peoplePool.map((p) => p.personId);
  const percent = method === "percentage";
  const exact = method === "exact";
  const equal = method === "equal";
  const values = percent ? m.percentInput : exact ? m.normalizedExact : m.weightInput;
  const setValues = percent ? m.setPercentInput : exact ? m.setExactInput : m.setWeightInput;
  // Offer the full remainder on any blank row, including when others are excluded.
  const emptyId = ids.find((id) => !values[id]?.trim());
  const selectedIds = ids.filter((id) => id === emptyId || values[id]?.trim());
  const options = { selectedIds, values };
  const fill = exact
    ? getExactSplitRemainder({ ...options, amount, currency })
    : percent
      ? getPercentageSplitRemainder(options)
      : null;
  const rest = exact || percent ? distributeSplit(ids, values, paymentTotal, currency, percent) : null;
  const blanks = rest ? Object.keys(rest).length : 0;
  const included = (id: string) => (equal ? orderedSelectedIds.includes(id) : Number(values[id] ?? 0) !== 0);
  const shares = allocation.ok
    ? allocation.shares
    : percent
      ? partialPercentageShares(ids, values, paymentTotal)
      : [];
  const amounts = new Map(shares.map((s) => [s.personId, formatMinorUnits(s.shareMinor, currency)]));
  if (m.membersLoading) return <p>Loading people…</p>;
  return (
    <>
      <div className="flex flex-wrap gap-1 rounded-xl bg-[var(--bm-surface)] p-1">
        {SPLIT_METHOD_OPTIONS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={method === id}
            onClick={() => {
              m.setSplitMethod(id);
              if (id === "itemized" && !m.items.length) m.addItemRow();
            }}
            className="min-h-10 flex-1 cursor-pointer rounded-lg px-1 text-xs font-semibold text-[var(--bm-text-muted)] aria-pressed:bg-[var(--bm-accent)] aria-pressed:text-[var(--bm-on-accent)]"
          >
            {id === "percentage" ? "Percent" : label}
          </button>
        ))}
      </div>
      {method === "itemized" ? (
        <ExpenseItems model={m} />
      ) : equal && peoplePool.length === 2 ? (
        <TwoPersonPresets model={m} />
      ) : (
        <>
          {(exact || percent) && <CustomActions model={m} />}
          <ExpensePeopleList key={method} model={m} included={included}>
            {(person, label) => {
              const id = person.personId;
              const value = values[id] ?? "";
              const update = (next: string) => setValues({ ...values, [id]: next });
              const result = (
                <span className="font-semibold tabular-nums text-[var(--bm-accent)]">
                  {amounts.get(id) ?? "—"}
                </span>
              );
              const identity = (
                <span className="flex min-w-0 flex-1 items-center gap-2 wrap-anywhere">
                  {m.personPicture(person)}
                  <span>
                    {label}
                    {(percent || method === "shares") && amounts.has(id) && (
                      <>
                        <span className="text-[var(--bm-text-muted)]">{m.isMe(id) ? " owe " : " owes "}</span>
                        {result}
                      </>
                    )}
                  </span>
                </span>
              );
              if (equal)
                return (
                  <button
                    type="button"
                    className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--bm-surface-subtle)] aria-pressed:bg-[var(--bm-accent-soft)] aria-pressed:font-semibold"
                    aria-label={label}
                    aria-pressed={included(id)}
                    onClick={() => m.toggleParticipant(id)}
                  >
                    {identity}
                    <span className="shrink-0">{result}</span>
                    <SelectionIndicator checked={included(id)} shape="checkbox" />
                  </button>
                );
              const step = (by: number) =>
                update(String(Math.max(0, Number(((Number(value) || 0) + by).toFixed(6)))));
              return (
                <div className={row}>
                  <div className="min-w-20 flex-1">{identity}</div>
                  {method === "shares" ? (
                    <div className="flex items-center">
                      <button
                        type="button"
                        aria-label={"Decrease shares for " + label}
                        className={action + " grid w-10 place-items-center"}
                        disabled={Number(value) <= 0}
                        onClick={() => step(-1)}
                      >
                        <Minus size={16} />
                      </button>
                      <input
                        type="search"
                        autoComplete="off"
                        inputMode="decimal"
                        className={field + " w-16"}
                        aria-label={"Shares for " + label}
                        value={value}
                        onChange={(e) => update(e.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={"Increase shares for " + label}
                        className={action + " grid w-10 place-items-center"}
                        onClick={() => step(1)}
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  ) : (
                    <CustomShare model={m} label={label} id={id} fill={rest ? fill : null} />
                  )}
                </div>
              );
            }}
          </ExpensePeopleList>
          {rest && blanks > 1 && blanks < ids.length && (
            <button
              type="button"
              className={shortcut + " w-full"}
              onClick={() => setValues({ ...values, ...rest })}
            >
              <Equal size={16} aria-hidden="true" />
              Split remaining equally ({blanks})
            </button>
          )}
        </>
      )}
    </>
  );
}

export function SplitShortcut({ model }: { model: AddExpenseSheetModel }) {
  const { splitMethod, peoplePool, paymentTotal, currency, setPercentInput, setExactInput } = model;
  if (splitMethod === "equal") {
    if (!peoplePool.length || peoplePool.length === 2) return null;
    const all = model.orderedSelectedIds.length === peoplePool.length;
    const Icon = all ? ListX : ListChecks;
    return (
      <button
        type="button"
        className={shortcut + " flex-auto"}
        onClick={() => model.setParticipantIds(all ? [] : peoplePool.map((person) => person.personId))}
      >
        <Icon aria-hidden="true" size={18} />
        {all ? "Clear everyone" : "Select everyone"}
      </button>
    );
  }
  const percent = splitMethod === "percentage";
  if (!percent && splitMethod !== "exact") return null;
  const values = distributeSplit(
    peoplePool.map((p) => p.personId),
    {},
    paymentTotal,
    currency,
    percent,
  );
  if (!values) return null;
  return (
    <button
      type="button"
      className={shortcut + " flex-1"}
      onClick={() => (percent ? setPercentInput : setExactInput)(values)}
    >
      <Equal aria-hidden="true" size={17} />
      Start from equal
    </button>
  );
}
