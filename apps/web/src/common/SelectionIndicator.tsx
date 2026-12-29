import { Check } from "lucide-react";

export function SelectionIndicator({
  checked,
  shape,
}: {
  checked: boolean;
  shape: "radio" | "checkbox";
}) {
  return (
    <span
      aria-hidden="true"
      className={
        "grid size-5 shrink-0 place-items-center border transition-colors " +
        (shape === "radio" ? "rounded-full " : "rounded-md ") +
        (checked
          ? "border-[var(--bm-accent)] bg-[var(--bm-accent)] text-[var(--bm-on-accent)]"
          : "border-[var(--bm-text-muted)]")
      }
    >
      {checked && <Check size={14} strokeWidth={3} />}
    </span>
  );
}
