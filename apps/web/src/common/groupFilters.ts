import type { GroupSummary } from "@billmates/schemas";
import type { CurrencySignedAmount } from "./currencyGroups";
import { isPersonalGroupId } from "./personalGroup";

export type GroupFilter = "active" | "archived" | "former" | "all";

export const GROUP_FILTER_OPTIONS: readonly { id: GroupFilter; label: string }[] = [
  { id: "active", label: "Active" },
  { id: "archived", label: "Archived" },
  { id: "former", label: "Former" },
  { id: "all", label: "All" },
];

export function isActiveGroupMember(group: GroupSummary, uid: string): boolean {
  return (group.activeMemberUids ?? group.memberUids).includes(uid);
}

export function isGroupActive(group: GroupSummary, uid: string): boolean {
  return !group.archived && isActiveGroupMember(group, uid);
}

export function canDeleteGroup(group: GroupSummary, uid: string): boolean {
  const active = group.activeMemberUids ?? group.memberUids;
  return (
    !isPersonalGroupId(group.groupId) &&
    !group.archived &&
    group.memberCount === 1 &&
    active.length === 1 &&
    active[0] === uid
  );
}

export function filterGroupsByStatus(
  groups: readonly GroupSummary[],
  uid: string,
  filter: GroupFilter,
): GroupSummary[] {
  switch (filter) {
    case "active":
      return groups.filter((group) => isGroupActive(group, uid));
    case "archived":
      return groups.filter((group) => group.archived);
    case "former":
      return groups.filter((group) => !isActiveGroupMember(group, uid));
    case "all":
      return [...groups];
  }
}

export function getGroupEmptyMessage(filter: GroupFilter, hasSearch = false): string {
  if (hasSearch) return "No groups match your search.";
  switch (filter) {
    case "active":
      return "No active groups.";
    case "archived":
      return "No archived groups.";
    case "former":
      return "No former groups.";
    case "all":
      return "No groups yet.";
  }
}

export function matchesGroupQuery(group: Pick<GroupSummary, "name">, query: string): boolean {
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = group.name.toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function filterGroupsByQuery(
  groups: readonly GroupSummary[],
  query: string,
): GroupSummary[] {
  return groups.filter((group) => matchesGroupQuery(group, query));
}

/** Returns null while the viewer's balance for the group is still unknown. */
export function isGroupUnsettled(
  amounts: readonly CurrencySignedAmount[] | undefined,
): boolean | null {
  if (!amounts) return null;
  return amounts.some((entry) => entry.amountMinor !== 0);
}

export interface GroupDirectorySections {
  readonly personal: GroupSummary[];
  readonly unsettled: GroupSummary[];
  readonly settled: GroupSummary[];
}

function byRecentActivity(a: GroupSummary, b: GroupSummary): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

/**
 * Splits a directory into the pinned personal group, unsettled groups and
 * settled groups. Sections keep the most recently updated groups first.
 * Returns null when any shared group's balance is still loading so rows do
 * not jump between sections once balances arrive.
 */
export function buildGroupDirectorySections(
  groups: readonly GroupSummary[],
  amountsFor: (group: GroupSummary) => readonly CurrencySignedAmount[] | undefined,
): GroupDirectorySections | null {
  const personal: GroupSummary[] = [];
  const unsettled: GroupSummary[] = [];
  const settled: GroupSummary[] = [];
  for (const group of groups) {
    if (isPersonalGroupId(group.groupId)) {
      personal.push(group);
      continue;
    }
    const state = isGroupUnsettled(amountsFor(group));
    if (state === null) return null;
    (state ? unsettled : settled).push(group);
  }
  unsettled.sort(byRecentActivity);
  settled.sort(byRecentActivity);
  return { personal, unsettled, settled };
}
