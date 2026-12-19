import { ExpenseIcon } from "../common/ExpenseIcon";
import { Select, SelectItem, DatePicker } from "../common/Controls";
import { useState, type FormEvent } from "react";
import { Pause, Play, Repeat, Square } from "lucide-react";
import { IconButton, Spinner } from "../common/ActionButton";
import { formatMinorUnits, type RecurrenceFrequency } from "@billmates/core";
import type { RecurringExpenseRecord } from "@billmates/schemas";
import { formatFirebaseError, useAuth } from "../context/AuthContext";

export function RecurringSchedulesCard({
  schedules,
  canManage,
  groupArchived,
}: {
  schedules: readonly RecurringExpenseRecord[];
  canManage: boolean;
  groupArchived?: boolean;
}) {
  const { updateSchedule, pauseSchedule, resumeSchedule, endSchedule } =
    useAuth();
  const [editing, setEditing] = useState<RecurringExpenseRecord | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editFrequency, setEditFrequency] =
    useState<RecurrenceFrequency>("monthly");
  const [editEndDate, setEditEndDate] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<{
    scheduleId: string;
    action: "pause" | "resume" | "end" | "edit";
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (schedules.length === 0) return null;

  function startEdit(sched: RecurringExpenseRecord) {
    setEditing(sched);
    setEditDescription(sched.description);
    setEditFrequency(sched.frequency);
    setEditEndDate(sched.endDate ?? "");
    setError(null);
  }

  async function handleSaveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setBusyId(editing.scheduleId);
    setBusyAction({ scheduleId: editing.scheduleId, action: "edit" });
    setError(null);
    try {
      await updateSchedule({
        scheduleId: editing.scheduleId,
        description: editDescription.trim(),
        frequency: editFrequency,
        endDate: editEndDate.trim() || null,
      });
      setEditing(null);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusyId(null);
      setBusyAction(null);
    }
  }

  async function handleAction(
    scheduleId: string,
    action: "pause" | "resume" | "end",
  ) {
    setBusyId(scheduleId);
    setBusyAction({ scheduleId, action });
    setError(null);
    try {
      if (action === "pause") await pauseSchedule({ scheduleId });
      else if (action === "resume") await resumeSchedule({ scheduleId });
      else await endSchedule({ scheduleId });
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusyId(null);
      setBusyAction(null);
    }
  }

  return (
    <section
      aria-label="Recurring schedules"
      className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 space-y-3"
    >
      <div className="flex items-center gap-2">
        <Repeat
          size={16}
          className="text-[var(--bm-accent)]"
          aria-hidden="true"
        />
        <h2 className="text-sm font-bold">Recurring expenses</h2>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs text-[var(--bm-negative)]"
        >
          {error}
        </div>
      ) : null}

      <ul className="divide-y divide-[var(--bm-border)]">
        {schedules.map((sched) => {
          const isBusy = busyId === sched.scheduleId;
          const readOnly =
            !canManage || Boolean(groupArchived) || sched.status === "ended";
          return (
            <li
              key={sched.scheduleId}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <ExpenseIcon
                    compact
                    description={sched.description}
                    category={sched.category}
                  />
                  <span className="font-bold wrap-anywhere">
                    {sched.description}
                  </span>
                  <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                    {sched.frequency}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      sched.status === "active"
                        ? "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                        : "bg-[var(--bm-surface-subtle)] text-[var(--bm-text-muted)]"
                    }`}
                  >
                    {sched.status}
                    {sched.pausedReason
                      ? ` (${sched.pausedReason.replace("_", " ")})`
                      : ""}
                  </span>
                </div>
                <div className="mt-0.5 text-[var(--bm-text-muted)]">
                  {formatMinorUnits(sched.amountMinor, sched.currency)} · Posted{" "}
                  {sched.postedCount} time(s)
                  {sched.nextOccurrenceDate
                    ? ` · Next: ${sched.nextOccurrenceDate}`
                    : ""}
                  {sched.endDate ? ` · Ends ${sched.endDate}` : ""}
                </div>
              </div>

              {!readOnly ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => startEdit(sched)}
                    className="rounded-lg border border-[var(--bm-border)] px-2.5 py-1 font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                  >
                    Edit future
                  </button>
                  {sched.status === "active" ? (
                    <IconButton
                      label="Pause"
                      icon={Pause}
                      size={13}
                      className="h-8 w-8 rounded-lg"
                      disabled={isBusy}
                      loading={
                        busyAction?.scheduleId === sched.scheduleId &&
                        busyAction.action === "pause"
                      }
                      onClick={() =>
                        void handleAction(sched.scheduleId, "pause")
                      }
                    />
                  ) : (
                    <IconButton
                      label="Resume"
                      icon={Play}
                      size={13}
                      variant="soft"
                      className="h-8 w-8 rounded-lg"
                      disabled={isBusy}
                      loading={
                        busyAction?.scheduleId === sched.scheduleId &&
                        busyAction.action === "resume"
                      }
                      onClick={() =>
                        void handleAction(sched.scheduleId, "resume")
                      }
                    />
                  )}
                  <IconButton
                    label="End"
                    icon={Square}
                    size={13}
                    variant="danger"
                    className="h-8 w-8 rounded-lg"
                    disabled={isBusy}
                    loading={
                      busyAction?.scheduleId === sched.scheduleId &&
                      busyAction.action === "end"
                    }
                    onClick={() => void handleAction(sched.scheduleId, "end")}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {editing ? (
        <form
          onSubmit={handleSaveEdit}
          className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3.5 space-y-3"
        >
          <div className="text-xs font-bold">
            Edit future occurrences for "{editing.description}"
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              autoComplete="off"
              type="search"
              required
              aria-label="Future description"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-1.5 text-xs"
            />
            <Select
              aria-label="Future frequency"
              value={editFrequency}
              onValueChange={(next) =>
                setEditFrequency(next as RecurrenceFrequency)
              }
              className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-1.5 text-xs"
            >
              <SelectItem value="daily">Daily</SelectItem>
              <SelectItem value="weekly">Weekly</SelectItem>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="yearly">Yearly</SelectItem>
            </Select>
            <DatePicker
              optional
              aria-label="Future end date"
              value={editEndDate}
              onValueChange={setEditEndDate}
              className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg border border-[var(--bm-border)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyId === editing.scheduleId}
              aria-busy={
                (busyAction?.scheduleId === editing.scheduleId &&
                  busyAction.action === "edit") ||
                undefined
              }
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              {busyAction?.scheduleId === editing.scheduleId &&
              busyAction.action === "edit" ? (
                <Spinner size={12} />
              ) : null}
              <span>
                {busyAction?.scheduleId === editing.scheduleId &&
                busyAction.action === "edit"
                  ? "Saving…"
                  : "Save future"}
              </span>
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
