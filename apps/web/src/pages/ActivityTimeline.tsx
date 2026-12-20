import { ExpenseBalance } from "../common/BalanceText";
import { myExpenseNetMinor } from "../common/ledgerEntries";
import { formatMinorUnits } from "@billmates/core";
import { Spinner } from "../common/ActionButton";
import { ExpenseIcon } from "../common/ExpenseIcon";
import { displayExpenseTime } from "../common/expenseTime";
import type { ActivityPageModel } from "./useActivityPageModel";

export function ActivityTimeline({ model }: { model: ActivityPageModel }) {
  const {
    account,
    groups,
    isOnline,
    undoing,
    setUndoError,
    setPendingUndo,
    setInspectedExpense,
    setInspectedSettlement,
    shortName,
    timeline,
  } = model;
  return (
    <ul className="space-y-3">
      {timeline.map((entry) => {
        if (entry.kind === "import") {
          const job = entry.item;
          const group = groups.find((g) => g.groupId === job.groupId);
          const count = job.importedCount + job.replayedCount;
          return (
            <li
              key={"import_" + job.importId}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4"
            >
              <div>
                <div className="text-sm font-bold">
                  {job.undoneAt ? "Import undone" : job.status === "completed" ? "Imported" : "Importing"} ·{" "}
                  {count} {count === 1 ? "record" : "records"}
                </div>
                <div className="mt-1 text-xs text-[var(--bm-text-muted)]">
                  {group?.name ?? "Group"} · {job.format === "splitwise_csv" ? "Splitwise" : "BillMates"} ·{" "}
                  {new Date(job.createdAt).toLocaleDateString()}
                </div>
                {job.undoSkipped ? (
                  <p className="text-xs">
                    {job.undoSkipped} edited {job.undoSkipped === 1 ? "record" : "records"} kept
                  </p>
                ) : null}
              </div>
              {job.ownerUid === account.uid &&
                group &&
                (group.activeMemberUids ?? group.memberUids).includes(account.uid) &&
                !group.archived &&
                job.status === "completed" &&
                !job.undoneAt && (
                  <button
                    type="button"
                    disabled={!!undoing || !isOnline}
                    aria-busy={undoing === job.importId || undefined}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    onClick={() => {
                      setUndoError("");
                      setPendingUndo({ job, groupName: group.name });
                    }}
                  >
                    {undoing === job.importId ? <Spinner size={13} /> : null}
                    <span>{undoing === job.importId ? "Undoing…" : job.undoIndex ? "Resume undo" : "Undo"}</span>
                  </button>
                )}
            </li>
          );
        }
        if (entry.kind === "settlement") {
          const s = entry.item;
          const fromIsMe =
            s.fromPersonId === account.uid || account.claimedGuestIds.includes(s.fromPersonId);
          const toIsMe =
            s.toPersonId === account.uid || account.claimedGuestIds.includes(s.toPersonId);
          const fromLabel = fromIsMe ? "You" : shortName(s.scopeId, s.fromName);
          const toLabel = toIsMe ? "you" : shortName(s.scopeId, s.toName);
          return (
            <li key={`set_${s.settlementId}`}>
              <button
                type="button"
                onClick={() => setInspectedSettlement(s)}
                className="flex w-full flex-wrap items-start justify-between gap-2 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
              >
                <div>
                  <div
                    className={`text-sm font-bold ${
                      s.status === "deleted" ? "line-through text-[var(--bm-text-muted)]" : ""
                    }`}
                  >
                    {fromLabel} paid {toLabel}
                    {s.status === "deleted" ? " [Undone]" : ""}
                  </div>
                  <div className="mt-1 text-xs text-[var(--bm-text-muted)]">
                    {s.groupName ?? "Non-group"} · Repayment
                    {s.note ? ` · ${s.note}` : ""}
                  </div>
                </div>
                <div className="text-xs font-bold">{formatMinorUnits(s.amountMinor, s.currency)}</div>
              </button>
            </li>
          );
        }

        const expense = entry.item;
        const myNet = myExpenseNetMinor(
          expense,
          (id) => id === account.uid || account.claimedGuestIds.includes(id),
        );
        const scopeLabel =
          expense.groupName ?? (expense.scopeType === "personal" ? "Personal" : "Non-group");

        return (
          <li key={`exp_${expense.expenseId}`}>
            <button
              type="button"
              onClick={() => setInspectedExpense(expense)}
              className="flex w-full items-start gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              <ExpenseIcon description={expense.description} category={expense.category} />
              <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2 wrap-anywhere">
                <div>
                  <div
                    className={`text-sm font-bold ${
                      expense.status === "deleted" ? "line-through text-[var(--bm-text-muted)]" : ""
                    }`}
                  >
                    {expense.description}
                    {expense.status === "deleted" ? " [Deleted]" : ""}
                  </div>
                  <div className="mt-1 text-xs text-[var(--bm-text-muted)]">
                    {scopeLabel} · Total {formatMinorUnits(expense.totalMinor, expense.currency)} ·{" "}
                    {expense.category}
                    {expense.tags.length > 0 ? ` (${expense.tags.map((t) => `#${t}`).join(" ")})` : ""} ·{" "}
                    <time dateTime={expense.expenseDate}>{displayExpenseTime(expense.expenseDate)}</time>
                  </div>
                </div>
                <div className="text-xs font-semibold">
                  {expense.status === "deleted" ? (
                    <span className="text-[var(--bm-text-muted)]">Deleted</span>
                  ) : expense.scopeType === "personal" ? (
                    <span className="text-[var(--bm-text-muted)]">Private</span>
                  ) : myNet ? (
                    <ExpenseBalance net={myNet} currency={expense.currency} />
                  ) : (
                    <span className="text-[var(--bm-text-muted)]">Not involved</span>
                  )}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
