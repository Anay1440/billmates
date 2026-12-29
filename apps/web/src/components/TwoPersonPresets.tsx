import { formatMinorUnits, splitEqually } from "@billmates/core";
import { SelectionIndicator } from "../common/SelectionIndicator";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function TwoPersonPresets({ model: m }: { model: AddExpenseSheetModel }) {
  const ids = m.peoplePool.map((p) => p.personId);
  const total = m.paymentTotal ?? 0;
  const half = total > 0 ? splitEqually(total, 2) : null;
  const money = (minor: number) => formatMinorUnits(minor, m.currency);
  const options = [
    {
      label: "Split equally",
      ids,
      note: half ? (half[0] === half[1] ? `${money(half[0]!)} each` : `${money(half[1]!)}–${money(half[0]!)}`) : null,
    },
    ...m.peoplePool.map((p) => {
      const me = m.isMe(p.personId);
      const short = m.personLabel(p.personId, p.displayName);
      return {
        label: me ? "All yours" : `All ${short}’s`,
        ids: [p.personId],
        note: total > 0 ? `${me ? "You owe" : `${short} owes`} ${money(total)}` : null,
      };
    }),
  ];
  return (
    <div role="group" aria-label="Quick split" className="bm-directory divide-y divide-[var(--bm-border)]">
      {options.map((option) => {
        const active =
          m.splitMethod === "equal" &&
          option.ids.length === m.orderedSelectedIds.length &&
          option.ids.every((id) => m.orderedSelectedIds.includes(id));
        return (
          <button
            key={option.ids.join(":")}
            type="button"
            aria-label={option.label}
            aria-pressed={active}
            disabled={
              m.scopeType === "standalone" &&
              !m.multiPayer &&
              option.ids.length === 1 &&
              option.ids[0] === m.payerId
            }
            onClick={() => {
              m.setSplitMethod("equal");
              m.setParticipantIds(option.ids);
            }}
            className={
              "flex min-h-14 w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 " +
              (active ? "bg-[var(--bm-accent-soft)] font-semibold" : "hover:bg-[var(--bm-surface-subtle)]")
            }
          >
            <span className="min-w-0 flex-1 text-sm">{option.label}</span>
            {option.note && (
              <span className="shrink-0 text-sm font-medium tabular-nums text-[var(--bm-text-muted)]">
                {option.note}
              </span>
            )}
            <SelectionIndicator checked={active} shape="radio" />
          </button>
        );
      })}
    </div>
  );
}
