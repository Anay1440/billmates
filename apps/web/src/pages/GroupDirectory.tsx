import type { GroupSummary } from "@billmates/schemas";
import { ChevronRight, Search } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { UserAvatar } from "../common/UserAvatar";
import {
  GROUP_FILTER_OPTIONS,
  getGroupEmptyMessage,
  isActiveGroupMember,
  type GroupDirectorySections,
  type GroupFilter,
} from "../common/groupFilters";

export function GroupDirectory({
  groups,
  sections,
  loading,
  accountUid,
  groupFilter,
  onFilterChange,
  search,
  onSearchChange,
  balanceLabel,
}: {
  groups: readonly GroupSummary[];
  sections: GroupDirectorySections | null;
  loading: boolean;
  accountUid: string;
  groupFilter: GroupFilter;
  onFilterChange: (filter: GroupFilter) => void;
  search: string;
  onSearchChange: (value: string) => void;
  balanceLabel: (group: GroupSummary) => ReactNode;
}) {
  const hasSearch = Boolean(search.trim());

  function renderRow(group: GroupSummary) {
    const isFormerMember = !isActiveGroupMember(group, accountUid);
    return (
      <Link key={group.groupId} to={"/app/groups/" + group.groupId}>
        <UserAvatar displayName={group.name} avatarUrl={group.avatarUrl} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <strong className="truncate">{group.name}</strong>
            {isFormerMember ? (
              <span className="shrink-0 rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                Former member
              </span>
            ) : null}
          </span>
          <span className="wrap-anywhere text-xs text-[var(--bm-text-muted)]">
            {balanceLabel(group)}
          </span>
        </span>
        {group.archived && <span className="text-xs">Archived</span>}
        <ChevronRight size={18} />
      </Link>
    );
  }

  function renderSection(id: string, title: string, rows: readonly GroupSummary[]) {
    if (rows.length === 0) return null;
    const headingId = "groups-" + id + "-heading";
    return (
      <section aria-labelledby={headingId} className="space-y-2">
        <h2
          id={headingId}
          className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--bm-text-muted)]"
        >
          {title} ({rows.length})
        </h2>
        <div className="bm-directory">{rows.map(renderRow)}</div>
      </section>
    );
  }

  return (
    <>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter groups">
        {GROUP_FILTER_OPTIONS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={groupFilter === tab.id}
            onClick={() => onFilterChange(tab.id)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              groupFilter === tab.id
                ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                : "border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-text-muted)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3 my-auto text-[var(--bm-text-muted)]"
        />
        <input
          autoComplete="off"
          type="search"
          data-search-clear
          aria-label="Search groups"
          placeholder="Search groups by name"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] py-2.5 pl-9 pr-3 text-sm"
        />
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-sm text-[var(--bm-text-muted)]">
          Loading groups…
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-center text-sm text-[var(--bm-text-muted)] space-y-2">
          <p>{getGroupEmptyMessage(groupFilter, hasSearch)}</p>
          {hasSearch ? (
            <button
              type="button"
              className="text-xs font-semibold text-[var(--bm-text)] underline cursor-pointer"
              onClick={() => onSearchChange("")}
            >
              Clear search
            </button>
          ) : null}
        </div>
      ) : sections === null ? (
        <nav aria-label="Group list" className="bm-directory">
          {groups.map(renderRow)}
        </nav>
      ) : (
        <nav aria-label="Group list" className="space-y-4">
          {sections.personal.length > 0 ? (
            <div className="bm-directory">{sections.personal.map(renderRow)}</div>
          ) : null}
          {renderSection("unsettled", "Unsettled", sections.unsettled)}
          {renderSection("settled", "Settled", sections.settled)}
        </nav>
      )}
    </>
  );
}
