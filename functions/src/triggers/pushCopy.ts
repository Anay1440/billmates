import type { NotificationRecord } from "@billmates/schemas";

export interface PushNotificationCopy {
  readonly title: string;
  readonly body: string;
}

export const DEFAULT_PUSH_COPY: PushNotificationCopy = {
  title: "New activity",
  body: "Open to view what changed.",
};

export const PUSH_COPY_BY_KIND: Record<NotificationRecord["kind"], PushNotificationCopy> = {
  expense_edited: { title: "Expense edited", body: "Open to view the details." },
  expense_deleted: { title: "Expense deleted", body: "Open to view the details." },
  expense_restored: { title: "Expense restored", body: "Open to view the details." },
  repayment_edited: { title: "Repayment edited", body: "Open to view the details." },
  repayment_deleted: { title: "Repayment deleted", body: "Open to view the details." },
  repayment_restored: { title: "Repayment restored", body: "Open to view the details." },
  group_member_added: { title: "Group member added", body: "Open to view the group." },
  group_member_removed: { title: "Group member removed", body: "Open to view the group." },
  group_member_left: { title: "Member left the group", body: "Open to view the group." },
  group_archived: { title: "Group archived", body: "Open to view the group." },
  group_unarchived: { title: "Group reopened", body: "Open to view the group." },
  guest_claimed: { title: "Guest account claimed", body: "Open to view the details." },
  recurring_created: { title: "Recurring schedule created", body: "Open to view the recurring expenses." },
  recurring_edited: { title: "Recurring schedule edited", body: "Open to view the recurring expenses." },
  recurring_resumed: { title: "Recurring schedule resumed", body: "Open to view the recurring expenses." },
  recurring_ended: { title: "Recurring schedule ended", body: "Open to view the recurring expenses." },
  recurring_deleted: { title: "Recurring schedule deleted", body: "Open to view the recurring expenses." },
  expense: {
    title: "New expense added",
    body: "Open to view the expense details.",
  },
  repayment: {
    title: "Repayment recorded",
    body: "Open to view the repayment details.",
  },
  comment: {
    title: "New comment",
    body: "Someone commented on an expense.",
  },
  recurring_posted: {
    title: "Recurring expense posted",
    body: "A scheduled expense was posted.",
  },
  recurring_paused: {
    title: "Recurring schedule paused",
    body: "A scheduled expense was paused.",
  },
  friend_request: {
    title: "Friend request",
    body: "You received a new friend request.",
  },
  friend_accepted: {
    title: "Friend request accepted",
    body: "Your friend request was accepted.",
  },
  group_invite: {
    title: "Group invitation",
    body: "You were invited to a group.",
  },
};

export function getPushNotificationCopy(kind: string | null | undefined): PushNotificationCopy {
  if (kind && Object.prototype.hasOwnProperty.call(PUSH_COPY_BY_KIND, kind)) {
    return PUSH_COPY_BY_KIND[kind as NotificationRecord["kind"]];
  }
  return DEFAULT_PUSH_COPY;
}

function isGroupScopeId(scopeId: string | null | undefined): scopeId is string {
  return (
    typeof scopeId === "string" &&
    scopeId.length > 0 &&
    !scopeId.startsWith("standalone_") &&
    !scopeId.startsWith("personal_")
  );
}

function getStandaloneFriendUid(scopeId: string | null | undefined): string | null {
  if (typeof scopeId !== "string" || !scopeId.startsWith("standalone_")) return null;
  const uid = scopeId.slice("standalone_".length);
  if (!uid || uid.includes("__") || uid.includes("/") || uid === "." || uid === "..") {
    return null;
  }
  return uid;
}

function getOtherPairUid(
  pairKey: string | null | undefined,
  recipientUid: string | null | undefined,
): string | null {
  if (!pairKey || !recipientUid) return null;
  const parts = pairKey.split("__");
  if (parts.length !== 2) return null;
  const [low, high] = parts;
  if (!low || !high) return null;
  const other = recipientUid === low ? high : recipientUid === high ? low : null;
  if (!other || other.includes("/") || other === "." || other === "..") return null;
  return other;
}

function getStandaloneFriendLedgerBase(
  scopeId: string | null | undefined,
  recipientUid: string | null | undefined,
): string | null {
  if (typeof scopeId !== "string" || !scopeId.startsWith("standalone_")) return null;
  const friendUid = getOtherPairUid(scopeId.slice("standalone_".length), recipientUid);
  return friendUid ? `/app/friends/${encodeURIComponent(friendUid)}` : null;
}

const EXPENSE_KINDS = new Set([
  "expense",
  "expense_edited",
  "expense_deleted",
  "expense_restored",
  "comment",
  "recurring_posted",
]);

const REPAYMENT_KINDS = new Set([
  "repayment",
  "repayment_edited",
  "repayment_deleted",
  "repayment_restored",
]);

const RECURRING_ACTIVE_KINDS = new Set([
  "recurring_created",
  "recurring_edited",
  "recurring_paused",
  "recurring_resumed",
]);

const RECURRING_INACTIVE_KINDS = new Set([
  "recurring_ended",
  "recurring_deleted",
]);

/**
 * Resolve the in-app relative path a notification should open when clicked.
 */
export function getNotificationPath(notif: {
  kind?: string | null;
  scopeId?: string | null;
  relatedId?: string | null;
  recipientUid?: string | null;
}): string {
  const kind = notif.kind ?? "";
  const scopeId = notif.scopeId ?? null;
  const relatedId = typeof notif.relatedId === "string" && notif.relatedId.length > 0 ? notif.relatedId : null;
  const groupBase = isGroupScopeId(scopeId) ? `/app/groups/${encodeURIComponent(scopeId)}` : null;

  if (EXPENSE_KINDS.has(kind)) {
    const base =
      groupBase ?? getStandaloneFriendLedgerBase(scopeId, notif.recipientUid) ?? "/app/activity";
    return relatedId ? `${base}?expense=${encodeURIComponent(relatedId)}` : base;
  }
  if (REPAYMENT_KINDS.has(kind)) {
    const base =
      groupBase ?? getStandaloneFriendLedgerBase(scopeId, notif.recipientUid) ?? "/app/activity";
    return relatedId ? `${base}?settlement=${encodeURIComponent(relatedId)}` : base;
  }
  if (RECURRING_ACTIVE_KINDS.has(kind) || RECURRING_INACTIVE_KINDS.has(kind)) {
    const friendUid = groupBase ? null : getStandaloneFriendUid(scopeId);
    const base = groupBase
      ? `${groupBase}/settings/recurring`
      : friendUid
        ? `/app/friends/${encodeURIComponent(friendUid)}/settings/recurring`
        : null;
    if (!base) return "/app/activity";
    return RECURRING_ACTIVE_KINDS.has(kind) && relatedId
      ? `${base}?schedule=${encodeURIComponent(relatedId)}`
      : base;
  }
  if (kind === "friend_request") {
    return "/app/friends?tab=requests";
  }
  if (kind === "friend_accepted") {
    const friendUid = getOtherPairUid(relatedId, notif.recipientUid);
    return friendUid ? `/app/friends/${encodeURIComponent(friendUid)}` : "/app/friends";
  }
  if (kind === "group_invite") {
    if (relatedId) return `/invite/${encodeURIComponent(relatedId)}`;
    return groupBase ?? "/app/groups";
  }
  if (kind === "group_member_added" || kind === "group_archived" || kind === "group_unarchived") {
    return groupBase ?? "/app/groups";
  }
  if (kind === "group_member_removed" || kind === "group_member_left") {
    return groupBase ? `${groupBase}/settings/members` : "/app/groups";
  }
  if (kind === "guest_claimed") {
    return groupBase ? `${groupBase}/settings/members` : "/app/friends";
  }
  return "/app/activity";
}
