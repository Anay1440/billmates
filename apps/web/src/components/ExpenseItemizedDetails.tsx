import { formatMinorUnits } from "@billmates/core";
import { UserAvatar } from "../common/UserAvatar";
import type { ExpenseDetailModalModel } from "./useExpenseDetailModalModel";

export function ExpenseItemizedDetails({ model }: { model: ExpenseDetailModalModel }) {
  const { expense, itemizedDetails, profileId, pictures, isSelf, personLabelCapital } = model;
  if (!itemizedDetails) {
    return <p className="text-xs text-[var(--bm-text-muted)]">No itemized breakdown available.</p>;
  }

  const nameById = new Map(expense.participants.map((p) => [p.personId, p.displayName]));
  const hasAdjustments =
    itemizedDetails.discountMinor > 0 || itemizedDetails.taxMinor > 0 || itemizedDetails.tipMinor > 0;
  const format = (minor: number) => formatMinorUnits(minor, expense.currency);

  const labelFor = (personId: string) => {
    const rawName = nameById.get(personId) ?? personId;
    return isSelf(personId) ? `${rawName} (You)` : personLabelCapital(personId, rawName);
  };

  return (
    <div className="space-y-4">
      <ul className="space-y-2.5">
        {itemizedDetails.items.map((item, idx) => (
          <li
            key={`${idx}-${item.description}`}
            className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 text-sm font-semibold wrap-anywhere">{item.description}</span>
              <span className="shrink-0 text-sm font-semibold tabular-nums">{format(item.amountMinor)}</span>
            </div>

            {item.allocations.length > 0 ? (
              <ul className="mt-2.5 space-y-1.5 border-t border-[var(--bm-border)] pt-2">
                {item.allocations.map((alloc) => (
                  <li key={alloc.personId} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 text-[var(--bm-text-muted)] wrap-anywhere">
                      <UserAvatar
                        size="sm"
                        displayName={nameById.get(alloc.personId) ?? alloc.personId}
                        avatarUrl={pictures.get(profileId(alloc.personId))}
                      />
                      <span className="truncate">{labelFor(alloc.personId)}</span>
                    </span>
                    <span className="shrink-0 font-medium tabular-nums text-[var(--bm-text)]">
                      {format(alloc.shareMinor)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-[var(--bm-text-muted)]">No participants assigned.</p>
            )}
          </li>
        ))}
      </ul>

      <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5 text-xs space-y-1.5">
        <div className="flex items-center justify-between text-[var(--bm-text-muted)]">
          <span>Items subtotal</span>
          <span className="font-medium tabular-nums text-[var(--bm-text)]">
            {format(itemizedDetails.itemsSubtotalMinor)}
          </span>
        </div>
        {itemizedDetails.discountMinor > 0 ? (
          <div className="flex items-center justify-between text-[var(--bm-text-muted)]">
            <span>Discount</span>
            <span className="font-medium tabular-nums text-[var(--bm-positive)]">
              -{format(itemizedDetails.discountMinor)}
            </span>
          </div>
        ) : null}
        {itemizedDetails.taxMinor > 0 ? (
          <div className="flex items-center justify-between text-[var(--bm-text-muted)]">
            <span>Tax</span>
            <span className="font-medium tabular-nums text-[var(--bm-text)]">
              +{format(itemizedDetails.taxMinor)}
            </span>
          </div>
        ) : null}
        {itemizedDetails.tipMinor > 0 ? (
          <div className="flex items-center justify-between text-[var(--bm-text-muted)]">
            <span>Tip</span>
            <span className="font-medium tabular-nums text-[var(--bm-text)]">
              +{format(itemizedDetails.tipMinor)}
            </span>
          </div>
        ) : null}
        <div className="flex items-center justify-between border-t border-[var(--bm-border)] pt-2 text-sm font-bold">
          <span>Total</span>
          <span className="tabular-nums">{format(expense.totalMinor)}</span>
        </div>
        {hasAdjustments ? (
          <p className="pt-0.5 text-[11px] text-[var(--bm-text-muted)]">
            Discount, tax, and tip are split proportionally by each person&apos;s item subtotal.
          </p>
        ) : null}
      </div>

      {hasAdjustments ? (
        <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--bm-text-muted)]">
            Per-person summary
          </h3>
          <ul className="mt-2 divide-y divide-[var(--bm-border)] text-xs">
            {expense.participants.map((p) => {
              const subtotal = itemizedDetails.subtotals[p.personId] ?? 0;
              const adjustment = p.shareMinor - subtotal;
              return (
                <li key={p.personId} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 font-medium wrap-anywhere">{labelFor(p.personId)}</span>
                  <div className="shrink-0 text-right tabular-nums text-[var(--bm-text-muted)]">
                    <span>Subtotal {format(subtotal)}</span>
                    {adjustment !== 0 ? (
                      <>
                        <span className="mx-1">·</span>
                        <span>
                          {adjustment > 0 ? `+${format(adjustment)}` : `-${format(-adjustment)}`}
                        </span>
                      </>
                    ) : null}
                    <span className="mx-1">·</span>
                    <span className="font-semibold text-[var(--bm-text)]">{format(p.shareMinor)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
