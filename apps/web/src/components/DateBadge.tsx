import { format, isValid, parseISO } from "date-fns";

export function DateBadge({ value }: { value: string }) {
  const parsed = parseISO(value);
  if (!isValid(parsed)) {
    return (
      <span
        aria-hidden="true"
        className="flex w-9 shrink-0 flex-col items-center justify-center rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] py-1 text-[10px] font-semibold text-[var(--bm-text-muted)]"
      >
        --
      </span>
    );
  }
  const month = format(parsed, "MMM").toUpperCase();
  const day = format(parsed, "d");
  return (
    <time
      dateTime={value}
      aria-label={format(parsed, "d MMMM yyyy")}
      className="flex w-9 shrink-0 flex-col overflow-hidden rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] text-center leading-none"
    >
      <span className="bg-[var(--bm-surface-subtle)] py-0.5 text-[9px] font-bold tracking-wider text-[var(--bm-text-muted)]">
        {month}
      </span>
      <span className="py-1 text-xs font-bold tabular-nums text-[var(--bm-text)]">
        {day}
      </span>
    </time>
  );
}
