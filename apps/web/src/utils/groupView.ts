export function resolveGroupView<T extends { groupId: string }>(
  groups: readonly T[],
  groupId: string | undefined,
  create: string | null,
) {
  return {
    createOpen: !groupId && create === "1",
    selectedGroup: groups.find((group) => group.groupId === groupId) ?? null,
  };
}
