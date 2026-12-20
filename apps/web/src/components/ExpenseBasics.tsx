import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@billmates/core";
import { ChevronRight, Pause } from "lucide-react";
import { Link } from "react-router";
import { formatMinorInput } from "../common/AddExpenseSheetShared";
import { ExpenseIcon } from "../common/ExpenseIcon";
import { Combobox } from "../common/Combobox";
import { Select, SelectItem } from "../common/Controls";
import { Switch } from "../common/Switch";
import { hasFinePointer } from "../common/inputModality";
import { ExpenseFriendsPicker } from "./ExpenseFriendsPicker";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpenseBasics({ model }: { model: AddExpenseSheetModel }) {
  const {
    accountUid,
    groups,
    editingExpense,
    editingSchedule,
    onClose,
    previousPanel,
    showPanel,
    scopeType,
    setScopeType,
    selectedGroupId,
    setSelectedGroupId,
    description,
    setDescription,
    amount,
    setAmount,
    currency,
    setCurrency,
    splitMethod,
    setParticipantIds,
    setStandaloneFriendIds,
    schedulePaused,
    setSchedulePaused,
    submitting,
    activeGroup,
    standalonePool,
    isImportedNet,
    descriptiveOnly,
    currencyDef,
    previewResult,
    effectiveCategory,
    resetSplit,
    sections,
  } = model;
  return (
    <>
      {descriptiveOnly ? (
        <div className="mt-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-text-muted)]">
          {isImportedNet
            ? "This imported net entry preserves unknown payer and share details. Only descriptive corrections (description, category, tags, date) are permitted."
            : "This expense involves a former group member. Only descriptive corrections (description, category, tags, date) are permitted."}
        </div>
      ) : null}

      {/* Scope selector (only when creating) */}
      {!editingExpense && !editingSchedule ? (
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "group", label: "Group" },
              { id: "standalone", label: "Friends" },
              { id: "personal", label: "Personal" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={scopeType === item.id}
              onClick={() => {
                if (item.id === scopeType) return;
                resetSplit();
                setScopeType(item.id);
                if (item.id === "personal") {
                  setParticipantIds([accountUid]);
                  setStandaloneFriendIds([]);
                } else if (item.id === "standalone") {
                  const nextIds = standalonePool.slice(0, 2).map((p) => p.personId);
                  setParticipantIds(nextIds);
                  setStandaloneFriendIds(nextIds.filter((id) => id !== accountUid));
                } else {
                  setStandaloneFriendIds([]);
                }
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                scopeType === item.id
                  ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                  : "border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-text-muted)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {scopeType === "group" && !editingExpense && !editingSchedule ? (
        groups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 text-center">
            <p className="text-xs text-[var(--bm-text-muted)]">
              No groups yet. Create one or switch to With friends / Personal.
            </p>
            <Link
              to="/app/groups?create=1"
              onClick={onClose}
              className="mt-2 inline-flex items-center rounded-xl px-3 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              Create group
            </Link>
          </div>
        ) : (
          <div>
            <label htmlFor="sheet-scope" className="block text-sm font-medium text-[var(--bm-text-muted)]">
              Group
            </label>
            <Combobox
              id="sheet-scope"
              mode="single"
              value={selectedGroupId}
              placeholder="Search groups…"
              emptyMessage="No matching groups."
              options={groups.map((group) => ({
                value: group.groupId,
                label: `${group.name} (${group.defaultCurrency})${group.archived ? " [Archived]" : ""}`,
                searchText: `${group.name} ${group.defaultCurrency}`,
              }))}
              onValueChange={(next) => {
                resetSplit();
                setSelectedGroupId(next);
              }}
              className="mt-1.5"
            />
          </div>
        )
      ) : null}

      {scopeType === "standalone" && !editingExpense ? (
        <ExpenseFriendsPicker model={model} />
      ) : null}

      <div>
        <label htmlFor="sheet-description" className="block text-sm font-medium text-[var(--bm-text-muted)]">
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
            autoFocus={!previousPanel.current && hasFinePointer()}
            required
            maxLength={160}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Lunch"
            className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] pl-10 pr-3 py-2.5 text-sm text-[var(--bm-text)]"
          />
        </div>
      </div>

      {!descriptiveOnly ? (
        <div className="grid grid-cols-[1fr_110px] gap-2">
          <div>
            <label htmlFor="sheet-amount" className="block text-sm font-medium text-[var(--bm-text-muted)]">
              {splitMethod === "itemized" ? "Itemized total" : "Amount"}
            </label>
            <div className="bm-input-shell mt-1.5 flex items-center gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2">
              <span className="text-base font-semibold text-[var(--bm-text-muted)]">
                {currencyDef?.symbol ?? currency}
              </span>
              {splitMethod === "itemized" ? (
                <span className="text-xl font-bold text-[var(--bm-text)]">
                  {previewResult.ok ? formatMinorInput(previewResult.totalMinor, currency) : "0"}
                </span>
              ) : (
                <input
                  autoComplete="off"
                  id="sheet-amount"
                  type="search"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="900"
                  className="w-full bg-transparent text-xl font-bold text-[var(--bm-text)]"
                />
              )}
            </div>
          </div>

          <div>
            <label htmlFor="sheet-currency" className="block text-sm font-medium text-[var(--bm-text-muted)]">
              Currency
            </label>
            <Select
              id="sheet-currency"
              value={currency}
              onValueChange={(next) => setCurrency(next as CurrencyCode)}
              className="mt-1.5 h-[46px] w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 text-sm text-[var(--bm-text)]"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.code}
                </SelectItem>
              ))}
            </Select>
          </div>
        </div>
      ) : null}

      <div className="bm-directory">
        {sections.map(({ name, icon: Icon, label, note }) => (
          <button
            type="button"
            key={name}
            data-panel={name}
            onClick={() => showPanel(name)}
            className="flex w-full items-center gap-3 border-b last:border-b-0 border-[var(--bm-border)] p-3 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
          >
            <Icon size={18} className="text-[var(--bm-accent)]" />
            <span className="min-w-0 flex-1">
              <strong className="block text-sm">{label}</strong>
              <span className="block truncate text-xs text-[var(--bm-text-muted)]">{note}</span>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
        {editingSchedule ? (
          <div className="flex w-full items-center gap-3 border-t border-[var(--bm-border)] p-3 text-left">
            <Pause size={18} className="shrink-0 text-[var(--bm-accent)]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <label
                htmlFor="schedule-paused-switch"
                className="block cursor-pointer text-sm font-bold"
              >
                Pause recurring expense
              </label>
              <span className="block truncate text-xs text-[var(--bm-text-muted)]">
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
