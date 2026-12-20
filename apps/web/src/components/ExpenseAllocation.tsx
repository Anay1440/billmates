import { formatMinorUnits } from "@billmates/core";
import { Check } from "lucide-react";
import { SPLIT_METHOD_OPTIONS } from "../common/AddExpenseSheetShared";
import { isExpensePayer } from "../utils/expenseSplit";
import {
  getExactSplitRemainder,
  getPercentageSplitRemainder,
} from "../utils/splitRemainder";
import { ExpenseItems } from "./ExpenseItems";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpenseAllocation({ model }: { model: AddExpenseSheetModel }) {
  const {
    amount,
    currency,
    membersLoading,
    splitMethod,
    setSplitMethod,
    participantIds,
    exactInput,
    setExactInput,
    percentInput,
    setPercentInput,
    weightInput,
    setWeightInput,
    items,
    setItems,
    peoplePool,
    personPicture,
    orderedSelectedIds,
    previewResult,
    isMe,
    personLabel,
    toggleParticipant,
  } = model;
  const exactRemainder =
    splitMethod === "exact"
      ? getExactSplitRemainder({
          amount,
          currency,
          selectedIds: orderedSelectedIds,
          values: exactInput,
        })
      : null;
  const percentRemainder =
    splitMethod === "percentage"
      ? getPercentageSplitRemainder({
          selectedIds: orderedSelectedIds,
          values: percentInput,
        })
      : null;
  return (
    <>
      <div>
        <div className="text-sm font-medium text-[var(--bm-text-muted)]">Method</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {SPLIT_METHOD_OPTIONS.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={splitMethod === m.id}
              onClick={() => {
                setSplitMethod(m.id);
                if (m.id === "itemized" && items.length === 0) {
                  setItems([
                    {
                      key: `item_${Date.now()}`,
                      description: "",
                      amount: "",
                      participantIds:
                        orderedSelectedIds.length > 0
                          ? orderedSelectedIds
                          : peoplePool.map((p) => p.personId),
                    },
                  ]);
                }
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                splitMethod === m.id
                  ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                  : "border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-text-muted)]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {splitMethod !== "itemized" ? (
        <div>
          <div className="text-sm font-medium text-[var(--bm-text-muted)]">Participants</div>
          <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
            To remove a payer, change Paid by first.
          </p>
          {membersLoading ? (
            <p className="mt-1.5 text-xs text-[var(--bm-text-muted)]">Loading people…</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {peoplePool.map((person) => {
                const selected = participantIds.includes(person.personId);
                return (
                  <button
                    key={person.personId}
                    type="button"
                    aria-pressed={selected}
                    disabled={selected && isExpensePayer(model, person.personId)}
                    onClick={() => toggleParticipant(person.personId)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      selected
                        ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                        : "border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-text-muted)]"
                    }`}
                  >
                    {selected ? <Check size={12} aria-hidden="true" /> : null}
                    {personPicture(person)}
                    <span>{personLabel(person.personId, person.displayName)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {splitMethod === "exact" ? (
            <div className="mt-3 space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3">
              {orderedSelectedIds.map((pid) => {
                const person = peoplePool.find((p) => p.personId === pid);
                const label = personLabel(pid, person?.displayName ?? pid);
                const showFill = exactRemainder?.personId === pid;
                return (
                  <div key={pid} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                      {person && personPicture(person)}
                      {label}
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      {showFill ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExactInput((prev) => ({
                              ...prev,
                              [pid]: exactRemainder.inputValue,
                            }))
                          }
                          aria-label={`Fill remaining ${exactRemainder.displayValue}`}
                          className="rounded-lg border border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--bm-accent)] whitespace-nowrap cursor-pointer hover:opacity-90"
                        >
                          Fill {exactRemainder.displayValue}
                        </button>
                      ) : null}
                      <input
                        autoComplete="off"
                        type="search"
                        inputMode="decimal"
                        aria-label={`Exact share for ${label}`}
                        value={exactInput[pid] ?? ""}
                        onChange={(e) =>
                          setExactInput((prev) => ({
                            ...prev,
                            [pid]: e.target.value,
                          }))
                        }
                        placeholder="0"
                        className="w-28 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1.5 text-right text-xs font-semibold"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {splitMethod === "percentage" ? (
            <div className="mt-3 space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3">
              {orderedSelectedIds.map((pid) => {
                const person = peoplePool.find((p) => p.personId === pid);
                const label = personLabel(pid, person?.displayName ?? pid);
                const showFill = percentRemainder?.personId === pid;
                return (
                  <div key={pid} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                      {person && personPicture(person)}
                      {label}
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      {showFill ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPercentInput((prev) => ({
                              ...prev,
                              [pid]: percentRemainder.inputValue,
                            }))
                          }
                          aria-label={`Fill remaining ${percentRemainder.displayValue}`}
                          className="rounded-lg border border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--bm-accent)] whitespace-nowrap cursor-pointer hover:opacity-90"
                        >
                          Fill {percentRemainder.displayValue}
                        </button>
                      ) : null}
                      <div className="flex items-center gap-1">
                        <input
                          autoComplete="off"
                          type="number"
                          step="0.0001"
                          min="0"
                          max="100"
                          aria-label={`Percentage for ${label}`}
                          value={percentInput[pid] ?? ""}
                          onChange={(e) =>
                            setPercentInput((prev) => ({
                              ...prev,
                              [pid]: e.target.value,
                            }))
                          }
                          placeholder="0"
                          className="w-24 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1.5 text-right text-xs font-semibold"
                        />
                        <span>%</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {splitMethod === "shares" ? (
            <div className="mt-3 space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3">
              {orderedSelectedIds.map((pid) => {
                const person = peoplePool.find((p) => p.personId === pid);
                const label = personLabel(pid, person?.displayName ?? pid);
                return (
                  <div key={pid} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                      {person && personPicture(person)}
                      {label}
                    </span>
                    <input
                      autoComplete="off"
                      type="number"
                      step="any"
                      min="0"
                      aria-label={`Weight for ${label}`}
                      value={weightInput[pid] ?? "1"}
                      onChange={(e) =>
                        setWeightInput((prev) => ({
                          ...prev,
                          [pid]: e.target.value,
                        }))
                      }
                      className="w-24 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1.5 text-right text-xs font-semibold"
                    />
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : (
        /* Itemized bill builder */
        <ExpenseItems model={model} />
      )}
      {/* Live share preview */}
      {previewResult.ok ? (
        <output
          aria-live="polite"
          className="block rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5"
        >
          <div className="space-y-1">
            {previewResult.shares.map((share) => {
              const person = peoplePool.find((m) => m.personId === share.personId);
              return (
                <div key={share.personId} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--bm-text-muted)]">
                    {isMe(share.personId)
                      ? "Your share"
                      : `${personLabel(share.personId, person?.displayName ?? share.personId)}'s share`}
                  </span>
                  <span className="font-bold text-[var(--bm-accent)]">
                    {formatMinorUnits(share.shareMinor, currency)}
                  </span>
                </div>
              );
            })}
          </div>
        </output>
      ) : null}
    </>
  );
}
