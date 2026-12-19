import type { GroupSummary } from "@billmates/schemas";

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

export function getGroupEmptyMessage(filter: GroupFilter): string {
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
