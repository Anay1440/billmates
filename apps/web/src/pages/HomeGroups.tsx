import { Link } from "react-router";
import { filterGroupsByStatus } from "../common/groupFilters";
import { formatGroupSubtitle } from "../common/personalGroup";
import { UserAvatar } from "../common/UserAvatar";
import { useGroupBalanceLabel } from "../common/useGroupBalanceLabel";
import type { HomePageModel } from "./useHomePageModel";

export function HomeGroups({ model }: { model: HomePageModel }) {
  const { account, displayGroups, groupsLoading, balances, rateInfo } = model;
  const activeGroups = filterGroupsByStatus(displayGroups, account.uid, "active").slice(0, 4);
  const groupBalanceLabel = useGroupBalanceLabel(activeGroups, balances, rateInfo);
  return (
    <section aria-labelledby="home-groups-heading" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="home-groups-heading" className="text-base font-bold">
          Your groups
        </h2>
        <Link to="/app/groups" className="text-sm font-semibold text-[var(--bm-accent)] hover:underline">
          View all
        </Link>
      </div>

      {groupsLoading ? (
        <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 text-sm text-[var(--bm-text-muted)]">
          Loading groups…
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {activeGroups.map((group) => (
            <Link
              key={group.groupId}
              to={`/app/groups/${group.groupId}`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 hover:bg-[var(--bm-surface-subtle)]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar displayName={group.name} avatarUrl={group.avatarUrl} size="sm" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">
                    {group.name}
                    {group.archived ? " [Archived]" : ""}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--bm-text-muted)]">
                    {formatGroupSubtitle(group)}
                  </div>
                </div>
              </div>
              <span className="max-w-1/2 shrink-0 wrap-anywhere text-right text-xs font-semibold text-[var(--bm-text-muted)]">
                {groupBalanceLabel(group)}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
