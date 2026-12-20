import type { RecurringExpenseRecord } from "@billmates/schemas";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { ExpenseIcon } from "../common/ExpenseIcon";
import { RecurringDetailModal } from "./RecurringDetailModal";

function capitalize(word: string): string {
  return word.length > 0 ? word[0]!.toUpperCase() + word.slice(1) : word;
}

export function RecurringSchedulesCard({
  schedules,
  canManage,
  groupArchived,
  loading = false,
  emptyMessage = "No recurring expenses yet. Add an expense and turn on Repeat expense to create one.",
  onEdit,
}: {
  schedules: readonly RecurringExpenseRecord[];
  canManage: boolean;
  groupArchived?: boolean;
  loading?: boolean;
  emptyMessage?: string;
  onEdit: (schedule: RecurringExpenseRecord, onCancel: () => void) => void;
}) {
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const visibleSchedules = schedules.filter((sched) => sched.status !== "ended");
  const selectedSchedule =
    selectedScheduleId
      ? (visibleSchedules.find((s) => s.scheduleId === selectedScheduleId) ?? null)
      : null;

  return (
    <section
      aria-label="Recurring schedules"
      className="space-y-4 border-t border-[var(--bm-border)] pt-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">
          Recurring expenses ({visibleSchedules.length})
        </h2>
      </div>

      {loading ? (
        <p className="text-sm text-[var(--bm-text-muted)]">Loading recurring expenses…</p>
      ) : visibleSchedules.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--bm-border)] p-6 text-center text-sm text-[var(--bm-text-muted)]">
          {emptyMessage}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {visibleSchedules.map((sched) => (
            <li key={sched.scheduleId}>
              <button
                type="button"
                onClick={() => setSelectedScheduleId(sched.scheduleId)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-3.5 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <ExpenseIcon
                    compact
                    description={sched.description}
                    category={sched.category}
                  />
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold wrap-anywhere">
                      {sched.description}
                    </span>
                    <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                      {capitalize(sched.frequency)}
                    </span>
                    {sched.status === "paused" ? (
                      <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                        Paused
                      </span>
                    ) : null}
                  </div>
                </div>
                <ChevronRight
                  size={16}
                  className="shrink-0 text-[var(--bm-text-muted)]"
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}
        </ul>
      )}

      <RecurringDetailModal
        schedule={selectedSchedule}
        canManage={canManage}
        groupArchived={groupArchived}
        onClose={() => setSelectedScheduleId(null)}
        onEdit={(sched) => onEdit(sched, () => setSelectedScheduleId(sched.scheduleId))}
      />
    </section>
  );
}
