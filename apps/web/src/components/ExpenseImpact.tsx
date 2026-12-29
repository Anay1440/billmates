import { formatMinorUnits } from "@billmates/core";
import { balanceColor } from "../common/BalanceText";

export function ExpenseImpact({
  net,
  currency,
  compact = false,
}: {
  net: number;
  currency: string;
  compact?: boolean;
}) {
  return (
    <div
      className={
        "rounded-xl bg-[var(--bm-surface-subtle)] text-center font-semibold tabular-nums " +
        (compact ? "mb-2 px-2 py-2 text-sm" : "p-4 text-lg")
      }
    >
      <span className={net ? balanceColor(net < 0) : "text-[var(--bm-text-muted)]"}>
        {net === 0
          ? "No balance change"
          : (net > 0 ? "You get back " : "You owe ") + formatMinorUnits(Math.abs(net), currency)}
      </span>
    </div>
  );
}
