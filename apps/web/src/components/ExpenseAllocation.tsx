import { formatMinorUnits } from "@billmates/core";
import { Check } from "lucide-react";
import { SPLIT_METHOD_OPTIONS } from "../common/AddExpenseSheetShared";
import { isExpensePayer } from "../utils/expenseSplit";
import { ExpenseItems } from "./ExpenseItems";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpenseAllocation({ model }: { model: AddExpenseSheetModel }) {
  const {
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
    toggleParticipant,
  } = model;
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
                    <span>{isMe(person.personId) ? `${person.displayName} (You)` : person.displayName}</span>
                  </button>
                );
              })}
            </div>
          )}

          {splitMethod === "exact" ? (
            <div className="mt-3 space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3">
              {orderedSelectedIds.map((pid) => {
                const person = peoplePool.find((p) => p.personId === pid);
                return (
                  <div key={pid} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                      {person && personPicture(person)}
                      {person?.displayName ?? pid}
                    </span>
                    <input
                      autoComplete="off"
                      type="search"
                      inputMode="decimal"
                      aria-label={`Exact share for ${person?.displayName ?? pid}`}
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
                );
              })}
            </div>
          ) : null}

          {splitMethod === "percentage" ? (
            <div className="mt-3 space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3">
              {orderedSelectedIds.map((pid) => {
                const person = peoplePool.find((p) => p.personId === pid);
                return (
                  <div key={pid} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                      {person && personPicture(person)}
                      {person?.displayName ?? pid}
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        autoComplete="off"
                        type="number"
                        step="0.0001"
                        min="0"
                        max="100"
                        aria-label={`Percentage for ${person?.displayName ?? pid}`}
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
                );
              })}
            </div>
          ) : null}

          {splitMethod === "shares" ? (
            <div className="mt-3 space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3">
              {orderedSelectedIds.map((pid) => {
                const person = peoplePool.find((p) => p.personId === pid);
                return (
                  <div key={pid} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                      {person && personPicture(person)}
                      {person?.displayName ?? pid}
                    </span>
                    <input
                      autoComplete="off"
                      type="number"
                      step="any"
                      min="0"
                      aria-label={`Weight for ${person?.displayName ?? pid}`}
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
                    {isMe(share.personId) ? "Your share" : `${person?.displayName ?? share.personId}'s share`}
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
