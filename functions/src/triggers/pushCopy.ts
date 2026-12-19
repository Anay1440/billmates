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

/**
 * Resolve the in-app relative path a notification should open when clicked.
 */
export function getNotificationPath(notif: {
  kind?: string | null;
  scopeId?: string | null;
  relatedId?: string | null;
}): string {
  const kind = notif.kind ?? "";
  const scopeId = notif.scopeId ?? null;
  const relatedId = typeof notif.relatedId === "string" && notif.relatedId.length > 0 ? notif.relatedId : null;
  const groupBase = isGroupScopeId(scopeId) ? `/app/groups/${encodeURIComponent(scopeId)}` : null;

  if (kind === "expense" || kind === "comment" || kind === "recurring_posted") {
    const base = groupBase ?? "/app/activity";
    return relatedId ? `${base}?expense=${encodeURIComponent(relatedId)}` : base;
  }
  if (kind === "repayment") {
    const base = groupBase ?? "/app/activity";
    return relatedId ? `${base}?settlement=${encodeURIComponent(relatedId)}` : base;
  }
  if (kind === "recurring_paused") {
    return groupBase ?? "/app/activity";
  }
  if (kind === "friend_request" || kind === "friend_accepted") {
    return "/app/friends";
  }
  if (kind === "group_invite") {
    if (relatedId) return `/invite/${encodeURIComponent(relatedId)}`;
    return groupBase ?? "/app/groups";
  }
  return "/app/activity";
}
