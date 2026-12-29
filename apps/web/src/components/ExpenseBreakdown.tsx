import { formatMinorUnits } from "@billmates/core";
import { balanceColor } from "../common/BalanceText";
import { UserAvatar } from "../common/UserAvatar";
import type { ExpenseDetailModalModel } from "./useExpenseDetailModalModel";

export function ExpenseBreakdown({ model: m }: { model: ExpenseDetailModalModel }) {
  const { expense, personLabelCapital, pictures, profileId } = m;
  const people = expense.participants;
  const payers = people.filter((p) => p.paidMinor > 0);
  const money = (amount: number) => formatMinorUnits(amount, expense.currency);
  const name = (p: (typeof people)[number]) => (
    <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
      <UserAvatar size="sm" displayName={p.displayName} avatarUrl={pictures.get(profileId(p.personId))} />
      {personLabelCapital(p.personId, p.displayName)}
    </span>
  );
  if (payers.length > 1)
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-right text-xs tabular-nums">
          <thead className="text-[var(--bm-text-muted)]">
            <tr>
              <th className="text-left">Person</th>
              <th>Paid</th>
              <th>Share</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => {
              const net = p.paidMinor - p.shareMinor;
              return (
                <tr key={p.personId} className="border-t border-[var(--bm-border)]">
                  <th className="py-3 pr-2 text-left font-medium">{name(p)}</th>
                  <td>{money(p.paidMinor)}</td>
                  <td className="px-2">{money(p.shareMinor)}</td>
                  <td className={net ? balanceColor(net < 0) : ""}>
                    {net > 0 ? "+" : ""}
                    {money(net)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  return (
    <ul className="mt-2 divide-y divide-[var(--bm-border)] text-sm">
      {people.map((p) => (
        <li key={p.personId} className="flex items-center justify-between gap-2 py-2">
          {name(p)}
          <div className="shrink-0 text-right text-xs text-[var(--bm-text-muted)] tabular-nums">
            {p.paidMinor > 0 && (
              <>
                <span>Paid {money(p.paidMinor)}</span>
                <span className="mx-1.5">·</span>
              </>
            )}
            <span>Share {money(p.shareMinor)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
