import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@billmates/core";
import { ChevronDown, ChevronRight, Pause } from "lucide-react";
import { ExpenseIcon, suggestExpenseCategory } from "../common/ExpenseIcon";
import { Select, SelectItem } from "../common/Controls";
import { Switch } from "../common/Switch";
import { hasFinePointer } from "../common/inputModality";
import { ExpenseFriendsPicker } from "./ExpenseFriendsPicker";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

function formatGroupedAmount(minorUnits: number, currency: string, decimals: number): string {
  const divisor = 10 ** decimals;
  const isWhole = minorUnits % divisor === 0;
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    minimumFractionDigits: isWhole ? 0 : decimals,
    maximumFractionDigits: isWhole ? 0 : decimals,
  }).format(minorUnits / divisor);
}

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
        <div className="flex flex-col items-center py-2">
          <div className="flex max-w-full items-center justify-center gap-2">
            <Select
              aria-label={`Currency: ${currencyDef?.name ?? currency} (${currency})`}
              id="sheet-currency"
              value={currency}
              onValueChange={(v) => setCurrency(v as CurrencyCode)}
              contentClassName="min-w-60"
              className="min-h-11 min-w-11 shrink-0 justify-center rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 text-[var(--bm-text)] transition-colors hover:bg-[var(--bm-surface-subtle)]"
              triggerIcon={
                <>
                  <span
                    className={
                      (currencyDef?.symbol ?? currency).length > 1
                        ? "text-sm font-bold tracking-wide"
                        : "text-xl font-semibold leading-none"
                    }
                  >
                    {currencyDef?.symbol ?? currency}
                  </span>
                  <ChevronDown size={14} aria-hidden="true" className="text-[var(--bm-text-muted)]" />
                </>
              }
            >
              {SUPPORTED_CURRENCIES.map((x) => (
                <SelectItem key={x.code} value={x.code}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="w-8 shrink-0 text-center font-bold text-[var(--bm-text-muted)]">
                      {x.symbol}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {x.name}
                      {x.minorUnits === 0 ? (
                        <span className="text-xs font-normal text-[var(--bm-text-muted)]">
                          {" · no decimals"}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-[var(--bm-text-muted)]">
                      {x.code}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </Select>
            {splitMethod === "itemized" ? (
              <button
                type="button"
                aria-label="Itemized total — edit items"
                onClick={() => showPanel("Split")}
                className="min-w-0 max-w-full cursor-pointer truncate rounded-xl px-2 py-0.5 text-4xl font-bold tabular-nums tracking-tight text-[var(--bm-text)] transition-colors hover:bg-[var(--bm-surface-subtle)]"
              >
                {allocation.ok
                  ? formatGroupedAmount(
                      allocation.totalMinor,
                      currency,
                      currencyDef?.minorUnits ?? 2,
                    )
                  : "—"}
              </button>
            ) : (
              <div className="bm-input-shell inline-grid min-w-[1ch] max-w-full items-center rounded-xl px-2 py-0.5 text-4xl font-bold tabular-nums">
                <span
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1 overflow-hidden whitespace-pre tracking-tight"
                >
                  {amount || "0"}
                </span>
                <input
                  aria-label="Amount"
                  id="sheet-amount"
                  size={1}
                  type="search"
                  autoComplete="off"
                  autoFocus={!previousPanel.current && hasFinePointer()}
                  inputMode={currencyDef?.minorUnits === 0 ? "numeric" : "decimal"}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  required
                  style={{ fontSize: "inherit" }}
                  className="col-start-1 row-start-1 w-0 min-w-full bg-transparent text-left tracking-tight"
                />
              </div>
            )}
          </div>
          {splitMethod === "itemized" && (
            <button
              type="button"
              onClick={() => showPanel("Split")}
              className="mt-1 cursor-pointer text-xs font-medium text-[var(--bm-text-muted)] hover:text-[var(--bm-accent)]"
            >
              {allocation.ok ? "From items · Edit" : "Add items to set total"}
            </button>
          )}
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
