export function getActiveMemberUids(group: {
  memberUids: string[];
  activeMemberUids?: string[];
}): string[] {
  return group.activeMemberUids ?? group.memberUids;
}
