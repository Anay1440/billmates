import { ExpenseBalance } from "../common/BalanceText";
import { myExpenseNetMinor } from "../common/ledgerEntries";
import { formatMinorUnits } from "@billmates/core";
import { Link } from "react-router";
import { ExpenseIcon } from "../common/ExpenseIcon";
import { displayExpenseTime } from "../common/expenseTime";
import type { HomePageModel } from "./useHomePageModel";

export function RecentExpenses({ model }: { model: HomePageModel }) {
  const { account, setInspectedExpense, activeRecentExpenses } = model;
  return (
    <section aria-labelledby="recent-expenses-heading" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="recent-expenses-heading" className="text-base font-bold">
          Recent expenses
        </h2>
        <Link to="/app/activity" className="text-sm font-semibold text-[var(--bm-accent)] hover:underline">
          All activity
        </Link>
      </div>

      {activeRecentExpenses.length === 0 ? (
        <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 text-sm text-[var(--bm-text-muted)]">
          No recorded expenses yet. Tap Add expense to record your first bill.
        </div>
      ) : (
        <ul className="divide-y divide-[var(--bm-border)] rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)]">
          {activeRecentExpenses.map((expense) => {
            const myNet = myExpenseNetMinor(
              expense,
              (id) => id === account.uid || account.claimedGuestIds.includes(id),
            );
            const scopeLabel =
              expense.groupName ?? (expense.scopeType === "personal" ? "Personal" : "Non-group");
            return (
              <li key={expense.expenseId}>
                <button
                  type="button"
                  onClick={() => setInspectedExpense(expense)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                >
                  <ExpenseIcon description={expense.description} category={expense.category} />
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <div
                      className={`text-sm font-semibold ${
                        expense.status === "deleted" ? "line-through text-[var(--bm-text-muted)]" : ""
                      }`}
                    >
                      {expense.description}
                      {expense.status === "deleted" ? " [Deleted]" : ""}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--bm-text-muted)]">
                      {scopeLabel} · {formatMinorUnits(expense.totalMinor, expense.currency)} ·{" "}
                      <time dateTime={expense.expenseDate}>{displayExpenseTime(expense.expenseDate)}</time>
                    </div>
                  </div>
                  <div className="text-right text-xs font-semibold">
                    {expense.status === "deleted" ? (
                      <span className="text-[var(--bm-text-muted)]">Deleted</span>
                    ) : expense.scopeType === "personal" ? (
                      <span className="text-[var(--bm-text-muted)]">Private</span>
                    ) : myNet ? (
                      <ExpenseBalance net={myNet} currency={expense.currency} />
                    ) : (
                      <span className="text-[var(--bm-text-muted)]">Settled</span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
