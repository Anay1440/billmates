import { ExpenseBalance } from "./BalanceText";
import { formatMinorUnits } from "@billmates/core";
import type { ExpenseRecord, SettlementRecord } from "@billmates/schemas";
import { Banknote } from "lucide-react";
import { ExpenseIcon } from "./ExpenseIcon";
import { myExpenseNetMinor, type LedgerDayGroup } from "./ledgerEntries";

export function LedgerHistoryList({
  groups,
  isMePerson,
  shortName,
  onSelectExpense,
  onSelectSettlement,
}: {
  groups: readonly LedgerDayGroup[];
  isMePerson: (personId: string, uid: string | null) => boolean;
  shortName: (name: string) => string;
  onSelectExpense: (expense: ExpenseRecord) => void;
  onSelectSettlement: (settlement: SettlementRecord) => void;
}) {
  return (
    <div className="mt-2">
      {groups.map((dayGroup) => (
        <div
          key={dayGroup.dayKey}
          style={{
            contentVisibility: "auto",
            containIntrinsicSize:
              "auto " + (40 + dayGroup.entries.length * 66) + "px",
          }}
        >
          <div className="mt-5 mb-1 flex items-center gap-2.5">
            <span aria-hidden="true" className="h-px w-3 shrink-0 bg-[var(--bm-border)]" />
            <h3 className="shrink-0 text-xs font-semibold uppercase tracking-wide text-[var(--bm-text-muted)]">
              {dayGroup.dayKey === "unknown" ? (
                dayGroup.label
              ) : (
                <time dateTime={dayGroup.dayKey}>{dayGroup.label}</time>
              )}
            </h3>
            <span aria-hidden="true" className="h-px flex-1 bg-[var(--bm-border)]" />
          </div>
          <ul className="divide-y divide-[var(--bm-border)]">
            {dayGroup.entries.map((entry) => {
              if (entry.kind === "settlement") {
                const s = entry.settlement;
                const fromLabel = isMePerson(s.fromPersonId, null) ? "You" : shortName(s.fromName);
                const toLabel = isMePerson(s.toPersonId, null) ? "you" : shortName(s.toName);
                return (
                  <li key={entry.key}>
                    <button
                      type="button"
                      onClick={() => onSelectSettlement(s)}
                      className="flex w-full items-center gap-2.5 px-1 py-3 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--bm-surface-subtle)] text-[var(--bm-positive)]"
                      >
                        <Banknote size={19} strokeWidth={1.85} />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-sm font-bold ${
                              s.status === "deleted" ? "line-through text-[var(--bm-text-muted)]" : ""
                            }`}
                          >
                            {fromLabel} paid {toLabel}
                            {s.status === "deleted" ? (
                              <span className="ml-1.5 text-xs font-semibold text-[var(--bm-negative)]">
                                [Undone]
                              </span>
                            ) : null}
                          </span>
                          <span
                            className={`shrink-0 text-sm font-bold tabular-nums ${
                              s.status === "deleted" ? "line-through text-[var(--bm-text-muted)]" : ""
                            }`}
                          >
                            {formatMinorUnits(s.amountMinor, s.currency)}
                          </span>
                        </div>
                        {s.note ? (
                          <div className="truncate text-xs text-[var(--bm-text-muted)]">{s.note}</div>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              }

              const expense = entry.expense;
              const payers = expense.participants.filter((p) => p.paidMinor > 0);
              const myNet = myExpenseNetMinor(expense, (id) => isMePerson(id, null));
              return (
                <li key={entry.key}>
                  <button
                    type="button"
                    onClick={() => onSelectExpense(expense)}
                    className="flex w-full items-center gap-2.5 px-1 py-3 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                  >
                    <ExpenseIcon description={expense.description} category={expense.category} />
                    <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm font-bold ${
                            expense.status === "deleted" ? "line-through text-[var(--bm-text-muted)]" : ""
                          }`}
                        >
                          {expense.description}
                          {expense.status === "deleted" ? " [Deleted]" : ""}
                        </span>
                        <span className="shrink-0 text-sm font-bold tabular-nums">
                          {formatMinorUnits(expense.totalMinor, expense.currency)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--bm-text-muted)]">
                        <span>
                          {expense.splitMethod === "imported_net"
                            ? "Imported net entry (payer & shares unknown)"
                            : "Paid by " +
                              (payers
                                .map((p) => (isMePerson(p.personId, null) ? "you" : shortName(p.displayName)))
                                .join(", ") ||
                                (isMePerson(expense.createdBy, null)
                                  ? "you"
                                  : shortName(expense.createdByName)))}
                        </span>
                        {myNet !== null && myNet !== 0 ? (
                          <span className="font-semibold tabular-nums">
                            <ExpenseBalance
                              net={myNet}
                              currency={expense.currency}
                              positiveLabel={expense.splitMethod === "imported_net" ? "You are owed" : "You lent"}
                            />
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
