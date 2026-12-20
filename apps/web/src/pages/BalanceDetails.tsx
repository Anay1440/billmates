import type { BalanceRecord } from "@billmates/schemas";
import { ChevronDown, ChevronRight, UserRound, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { ExpenseBalance } from "../common/BalanceText";
import { UserAvatar } from "../common/UserAvatar";
import { usePictures } from "../common/usePictures";
import { useAppShell } from "../components/AppShell";
import { balanceDestinations } from "./balanceDestinations";

export function BalanceDetails({
  balances,
}: {
  balances: BalanceRecord[] | null;
}) {
  const [open, setOpen] = useState(false);
  if (!balances?.some((b) => b.netMinor !== 0)) return null;
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group mt-4 border-t border-[var(--bm-border)]"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between pt-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        Balance details
        <ChevronDown
          size={18}
          aria-hidden="true"
          className="group-open:rotate-180"
        />
      </summary>
      {open && <BalanceRows balances={balances} />}
    </details>
  );
}

function BalanceRows({ balances }: { balances: BalanceRecord[] }) {
  const { groupLinks, people } = balanceDestinations(useAppShell());
  const outstanding = balances.filter((b) => b.netMinor !== 0);
  const pictures = usePictures(
    outstanding.map((b) => (b.groupId ? null : (people.get(b.scopeId)?.uid ?? null))),
  );
  return (
    <ul className="divide-y divide-[var(--bm-border)]">
      {outstanding.map(
        ({ balanceId, groupId, scopeId, netMinor, currency }) => {
          const Icon = groupId ? Users : UserRound;
          const resolved = groupId
            ? groupLinks.get(groupId)
            : people.get(scopeId);
          const destination = resolved ?? {
            name: groupId
              ? "Group balance · View activity"
              : "Standalone balance · View activity",
            to: "/app/activity",
          };
          const avatarUrl = groupId
            ? resolved?.avatarUrl
            : resolved?.uid
              ? pictures.get(resolved.uid)
              : null;
          return (
            <li key={balanceId}>
              <Link
                to={destination.to}
                className="flex min-h-12 items-center gap-2.5 rounded-lg py-2 text-sm hover:bg-[var(--bm-surface-subtle)]"
              >
                {resolved ? (
                  <UserAvatar
                    displayName={destination.name}
                    avatarUrl={avatarUrl}
                    size="sm"
                  />
                ) : (
                  <Icon
                    size={16}
                    aria-label={groupId ? "Group" : "Standalone"}
                    className="shrink-0 text-[var(--bm-text-muted)]"
                  />
                )}
                <span className="min-w-0 flex-1 wrap-anywhere font-medium">
                  {destination.name}
                </span>
                <span className="max-w-1/2 wrap-anywhere text-right">
                  <ExpenseBalance net={netMinor} currency={currency} />
                </span>
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 text-[var(--bm-text-muted)]"
                />
              </Link>
            </li>
          );
        },
      )}
    </ul>
  );
}
