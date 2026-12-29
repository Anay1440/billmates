import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@billmates/core";
import { ChevronRight, Pause } from "lucide-react";
import { formatMinorInput } from "../common/AddExpenseSheetShared";
import { ExpenseIcon, suggestExpenseCategory } from "../common/ExpenseIcon";
import { Select, SelectItem } from "../common/Controls";
import { Switch } from "../common/Switch";
import { hasFinePointer } from "../common/inputModality";
import { ExpenseFriendsPicker } from "./ExpenseFriendsPicker";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpenseBasics({ model }: { model: AddExpenseSheetModel }) {
  const {
    editingExpense,
    editingSchedule,

    previousPanel,
    showPanel,
    scopeType,
    description,
    setDescription,
    amount,
    setAmount,
    currency,
    setCurrency,
    splitMethod,
    schedulePaused,
    setSchedulePaused,
    submitting,
    activeGroup,
    isImportedNet,
    descriptiveOnly,
    currencyDef,
    allocation,
    effectiveCategory,
    sections,
  } = model;
  return (
    <>
      {model.duplicateSource && (
        <p className="text-center text-sm text-[var(--bm-text-muted)]">New copy · Review before saving</p>
      )}
      {descriptiveOnly ? (
        <div className="mt-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-text-muted)]">
          {isImportedNet
            ? "This imported net entry preserves unknown payer and share details. Only descriptive corrections (description, category, tags, date) are permitted."
            : "This expense involves a former group member. Only descriptive corrections (description, category, tags, date) are permitted."}
        </div>
      ) : null}

      {!descriptiveOnly && (
        <div className="flex items-center gap-3 py-1">
          <Select
            aria-label="Currency"
            id="sheet-currency"
            value={currency}
            onValueChange={(v) => setCurrency(v as CurrencyCode)}
            className="h-11 shrink-0 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 text-sm font-semibold"
          >
            {SUPPORTED_CURRENCIES.map((x) => (
              <SelectItem key={x.code} value={x.code}>
                {x.code}
              </SelectItem>
            ))}
          </Select>
          <div className="bm-input-shell flex min-w-0 flex-1 items-center justify-end gap-1.5 rounded-xl px-2 text-4xl font-bold tabular-nums">
            <span className="shrink-0 text-[var(--bm-text-muted)]">{currencyDef?.symbol ?? currency}</span>
            {splitMethod === "itemized" ? (
              <span aria-label="Itemized total" className="truncate">
                {allocation.ok ? formatMinorInput(allocation.totalMinor, currency) : "—"}
              </span>
            ) : (
              <input
                aria-label="Amount"
                id="sheet-amount"
                type="search"
                autoComplete="off"
                autoFocus={!previousPanel.current && hasFinePointer()}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                required
                style={{ fontSize: "inherit" }}
                className="min-w-0 w-full bg-transparent text-right"
              />
            )}
          </div>
        </div>
      )}
      <div>
        <label htmlFor="sheet-description" className="sr-only">
          Description
        </label>
        <div className="relative mt-1.5">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
            <ExpenseIcon compact description={description} category={effectiveCategory} />
          </span>
          <input
            autoComplete="off"
            id="sheet-description"
            type="search"
            autoFocus={
              (descriptiveOnly || splitMethod === "itemized") && !previousPanel.current && hasFinePointer()
            }
            required
            maxLength={160}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              if (!model.categoryManual) model.setCategory(suggestExpenseCategory(event.target.value));
            }}
            placeholder="What was it for?"
            className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] pl-10 pr-3 py-2.5 text-sm text-[var(--bm-text)]"
          />
        </div>
      </div>

      {editingSchedule && scopeType === "standalone" && !editingExpense ? (
        <ExpenseFriendsPicker model={model} />
      ) : null}
      <div className="bm-directory">
        {sections
          .filter(
            (s) =>
              (!descriptiveOnly && scopeType !== "personal") ||
              (s.name !== "Split" && s.name !== "Payers"),
          )
          .map(({ name, icon: Icon, label, note }) => (
            <button
              type="button"
              key={name}
              data-panel={name}
              aria-label={name === "SharedWith" ? label : undefined}
              aria-describedby={name === "SharedWith" ? "sheet-destination-note" : undefined}
              onClick={() => showPanel(name)}
              className="flex w-full items-center gap-3 border-b last:border-b-0 border-[var(--bm-border)] p-3 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              <Icon size={18} className="text-[var(--bm-accent)]" />
              <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <strong className="block text-sm">{label}</strong>
                <span
                  id={name === "SharedWith" ? "sheet-destination-note" : undefined}
                  className="block min-w-0 truncate text-sm text-[var(--bm-text-muted)]"
                >
                  {note}
                </span>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
        {editingSchedule ? (
          <div className="flex w-full items-center gap-3 border-t border-[var(--bm-border)] p-3 text-left">
            <Pause size={18} className="shrink-0 text-[var(--bm-accent)]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <label htmlFor="schedule-paused-switch" className="block cursor-pointer text-sm font-bold">
                Pause recurring expense
              </label>
              <span className="block min-w-0 truncate text-sm text-[var(--bm-text-muted)]">
                Temporarily stop future payments
              </span>
            </div>
            <Switch
              id="schedule-paused-switch"
              aria-label="Pause recurring expense"
              checked={schedulePaused}
              disabled={submitting || Boolean(activeGroup?.archived)}
              onCheckedChange={setSchedulePaused}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}
