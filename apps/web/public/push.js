const DEFAULT_PUSH_COPY = {
  title: "New activity",
  body: "Open to view what changed.",
};

const PUSH_COPY_BY_KIND = {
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

const DEFAULT_PUSH_URL = "/app/activity";

function isSafeRelativePath(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\");
}

function isGroupScopeId(scopeId) {
  return (
    typeof scopeId === "string" &&
    scopeId.length > 0 &&
    !scopeId.startsWith("standalone_") &&
    !scopeId.startsWith("personal_")
  );
}

function getStandaloneFriendUid(scopeId) {
  if (typeof scopeId !== "string" || !scopeId.startsWith("standalone_")) return null;
  const uid = scopeId.slice("standalone_".length);
  if (!uid || uid.includes("__") || uid.includes("/") || uid === "." || uid === "..") {
    return null;
  }
  return uid;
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

function resolveNotificationPath(data) {
  if (!data || typeof data !== "object") return DEFAULT_PUSH_URL;
  if (isSafeRelativePath(data.url)) return data.url;
  const kind = typeof data.kind === "string" ? data.kind : "";
  const scopeId = typeof data.scopeId === "string" ? data.scopeId : null;
  const relatedId = typeof data.relatedId === "string" && data.relatedId.length > 0 ? data.relatedId : null;
  const groupBase = isGroupScopeId(scopeId) ? `/app/groups/${encodeURIComponent(scopeId)}` : null;

  if (EXPENSE_KINDS.has(kind)) {
    const base = groupBase || "/app/activity";
    return relatedId ? `${base}?expense=${encodeURIComponent(relatedId)}` : base;
  }
  if (REPAYMENT_KINDS.has(kind)) {
    const base = groupBase || "/app/activity";
    return relatedId ? `${base}?settlement=${encodeURIComponent(relatedId)}` : base;
  }
  if (RECURRING_ACTIVE_KINDS.has(kind) || RECURRING_INACTIVE_KINDS.has(kind)) {
    const friendUid = groupBase ? null : getStandaloneFriendUid(scopeId);
    const base = groupBase
      ? `${groupBase}/settings/recurring`
      : friendUid
        ? `/app/friends/${encodeURIComponent(friendUid)}/settings/recurring`
        : null;
    if (!base) return DEFAULT_PUSH_URL;
    return RECURRING_ACTIVE_KINDS.has(kind) && relatedId
      ? `${base}?schedule=${encodeURIComponent(relatedId)}`
      : base;
  }
  if (kind === "friend_request") {
    return "/app/friends?tab=requests";
  }
  if (kind === "friend_accepted") {
    return "/app/friends";
  }
  if (kind === "group_invite") {
    if (relatedId) return `/invite/${encodeURIComponent(relatedId)}`;
    return groupBase || "/app/groups";
  }
  if (kind === "group_member_added" || kind === "group_archived" || kind === "group_unarchived") {
    return groupBase || "/app/groups";
  }
  if (kind === "group_member_removed" || kind === "group_member_left") {
    return groupBase ? `${groupBase}/settings/members` : "/app/groups";
  }
  if (kind === "guest_claimed") {
    return groupBase ? `${groupBase}/settings/members` : "/app/friends";
  }
  return DEFAULT_PUSH_URL;
}

function getPushPayload(event) {
  try {
    const payload = event.data && typeof event.data.json === "function" ? event.data.json() : null;
    const rawData = payload && payload.data && typeof payload.data === "object" ? payload.data : {};
    const kind = typeof rawData.kind === "string" ? rawData.kind : null;
    const fallback =
      kind && Object.prototype.hasOwnProperty.call(PUSH_COPY_BY_KIND, kind)
        ? PUSH_COPY_BY_KIND[kind]
        : DEFAULT_PUSH_COPY;
    const notif =
      payload && payload.notification && typeof payload.notification === "object"
        ? payload.notification
        : null;
    const title = notif && typeof notif.title === "string" ? notif.title.trim() : "";
    const body = notif && typeof notif.body === "string" ? notif.body.trim() : "";
    return {
      title: title || fallback.title,
      body: body || fallback.body,
      data: {
        url: resolveNotificationPath(rawData),
        ...(kind ? { kind } : {}),
        ...(typeof rawData.notificationId === "string" ? { notificationId: rawData.notificationId } : {}),
        ...(typeof rawData.scopeId === "string" ? { scopeId: rawData.scopeId } : {}),
        ...(typeof rawData.relatedId === "string" ? { relatedId: rawData.relatedId } : {}),
      },
    };
  } catch {
    return {
      title: DEFAULT_PUSH_COPY.title,
      body: DEFAULT_PUSH_COPY.body,
      data: { url: DEFAULT_PUSH_URL },
    };
  }
}

self.addEventListener("push", (event) => {
  const push = getPushPayload(event);
  event.waitUntil(
    self.registration.showNotification(push.title, {
      body: push.body,
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      data: push.data,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = resolveNotificationPath(event.notification && event.notification.data);
  const target = new URL(path, self.location.origin);
  const targetUrl = target.href;
  // WindowClient.url can still reflect the original load after the app
  // consumes a detail link with history.replaceState.
  const opensDetail =
    target.searchParams.has("expense") ||
    target.searchParams.has("settlement") ||
    target.searchParams.has("schedule");

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const existing = windowClients.find((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });

      if (existing) {
        if (!opensDetail && existing.url === targetUrl && typeof existing.focus === "function") {
          await existing.focus();
          return;
        }
        if (typeof existing.navigate === "function") {
          try {
            const navigated = await existing.navigate(targetUrl);
            const focusTarget = navigated || existing;
            if (typeof focusTarget.focus === "function") {
              await focusTarget.focus();
            }
            return;
          } catch {
            // Fall through to openWindow if the existing client cannot navigate.
          }
        }
      }

      if (typeof self.clients.openWindow === "function") {
        await self.clients.openWindow(targetUrl);
      }
    })(),
  );
});
