export function Switch({
  id,
  "aria-label": ariaLabel,
  checked,
  onCheckedChange,
  disabled,
  busy,
}: {
  id?: string;
  "aria-label"?: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-label={ariaLabel}
      aria-checked={checked}
      aria-busy={busy || undefined}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className="inline-flex h-11 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full disabled:opacity-50 disabled:cursor-default"
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 items-center rounded-full border px-0.5 transition-colors ${
          checked
            ? "border-transparent bg-[var(--bm-accent)]"
            : "border-[var(--bm-border)] bg-[var(--bm-border)]"
        }`}
      >
        <span
          className={`block h-5 w-5 rounded-full shadow-sm transition-transform ${
            checked
              ? "translate-x-[18px] bg-[var(--bm-on-accent)]"
              : "translate-x-0 bg-[var(--bm-surface)]"
          }`}
        />
      </span>
    </button>
  );
}
