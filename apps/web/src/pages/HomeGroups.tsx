import { Plus } from "lucide-react";
import { Link } from "react-router";
import type { HomePageModel } from "./useHomePageModel";

export function HomeGroups({ model }: { model: HomePageModel }) {
  const { groups, groupsLoading, formatGroupBalanceLabel } = model;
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
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-center">
          <p className="text-sm font-medium text-[var(--bm-text)]">No groups yet</p>
          <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
            Create a group like “Goa trip” with test members to prepare your shared ledger.
          </p>
          <Link
            to="/app/groups?create=1"
            className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            <Plus size={16} />
            <span>Create a group</span>
          </Link>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {groups.slice(0, 4).map((group) => (
            <Link
              key={group.groupId}
              to={`/app/groups/${group.groupId}`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 hover:bg-[var(--bm-surface-subtle)]"
            >
              <div>
                <div className="text-sm font-bold">
                  {group.name}
                  {group.archived ? " [Archived]" : ""}
                </div>
                <div className="mt-0.5 text-xs text-[var(--bm-text-muted)]">
                  {group.memberCount} members · {group.defaultCurrency}
                </div>
              </div>
              <span className="text-right text-xs font-semibold text-[var(--bm-text-muted)]">
                {formatGroupBalanceLabel(group.groupId)}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
