import { isPersonalGroupId, personalGroupId } from "@billmates/core";
import type { GroupSummary, UserAccount } from "@billmates/schemas";

export { isPersonalGroupId, personalGroupId };

export function buildPersonalGroup(account: UserAccount): GroupSummary {
  return {
    groupId: personalGroupId(account.uid),
    name: "Personal",
    avatarUrl: account.personalGroupAvatarUrl ?? null,
    defaultCurrency: account.defaultCurrency,
    simplifyDebts: false,
    archived: false,
    memberUids: [account.uid],
    activeMemberUids: [account.uid],
    memberCount: 1,
    createdBy: account.uid,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

export function withPersonalGroup(
  account: UserAccount,
  groups: readonly GroupSummary[],
): GroupSummary[] {
  const personal = buildPersonalGroup(account);
  const shared = groups.filter((group) => !isPersonalGroupId(group.groupId));
  return [personal, ...shared];
}

export function formatGroupSubtitle(group: GroupSummary, includeMode = false): string {
  if (isPersonalGroupId(group.groupId)) {
    return includeMode
      ? `Only you · ${group.defaultCurrency} · Private`
      : `Only you · ${group.defaultCurrency}`;
  }
  const membersLabel = `${group.memberCount} ${group.memberCount === 1 ? "member" : "members"}`;
  if (!includeMode) {
    return `${membersLabel} · ${group.defaultCurrency}`;
  }
  return `${membersLabel} · ${group.defaultCurrency} · ${
    group.simplifyDebts ? "Simplified debts" : "Direct debts"
  }`;
}
