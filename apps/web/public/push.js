const DEFAULT_PUSH_COPY = {
  title: "New activity",
  body: "Open to view what changed.",
};

const PUSH_COPY_BY_KIND = {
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

function resolveNotificationPath(data) {
  if (!data || typeof data !== "object") return DEFAULT_PUSH_URL;
  if (isSafeRelativePath(data.url)) return data.url;
  const kind = typeof data.kind === "string" ? data.kind : "";
  const scopeId = typeof data.scopeId === "string" ? data.scopeId : null;
  const relatedId = typeof data.relatedId === "string" && data.relatedId.length > 0 ? data.relatedId : null;
  const groupBase = isGroupScopeId(scopeId) ? `/app/groups/${encodeURIComponent(scopeId)}` : null;

  if (kind === "expense" || kind === "comment" || kind === "recurring_posted") {
    const base = groupBase || "/app/activity";
    return relatedId ? `${base}?expense=${encodeURIComponent(relatedId)}` : base;
  }
  if (kind === "repayment") {
    const base = groupBase || "/app/activity";
    return relatedId ? `${base}?settlement=${encodeURIComponent(relatedId)}` : base;
  }
  if (kind === "recurring_paused") {
    return groupBase || "/app/activity";
  }
  if (kind === "friend_request" || kind === "friend_accepted") {
    return "/app/friends";
  }
  if (kind === "group_invite") {
    if (relatedId) return `/invite/${encodeURIComponent(relatedId)}`;
    return groupBase || "/app/groups";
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
  const opensDetail = target.searchParams.has("expense") || target.searchParams.has("settlement");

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
