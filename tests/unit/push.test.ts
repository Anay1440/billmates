import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, expect, it, vi } from "vitest";
import { getPushToken, isWebPushConfigured } from "../../apps/web/src/pwa/push";
import {
  PUSH_PROMPT_DISMISSED_KEY,
  dismissPushPrompt,
  getNotificationPermission,
  isPushPromptDismissed,
  isPushSupported,
  shouldShowPushPrompt,
  type PushPromptEligibility,
} from "../../apps/web/src/pwa/pushPrompt";
import {
  DEFAULT_PUSH_COPY,
  PUSH_COPY_BY_KIND,
  getNotificationPath,
  getPushNotificationCopy,
} from "../../functions/src/triggers/pushCopy";

const getToken = vi.hoisted(() => vi.fn().mockResolvedValue("device-token"));
vi.mock("../../apps/web/src/firebase", () => ({
  getServices: () => ({ auth: { app: {} } }),
}));
vi.mock("firebase/messaging", () => ({
  getMessaging: () => "messaging",
  getToken,
  isSupported: async () => true,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("reports a missing site key before requesting browser permission", async () => {
  vi.stubEnv("PROD", true);
  vi.stubEnv("VITE_FIREBASE_CONFIG", "{}");
  vi.stubEnv("VITE_FIREBASE_VAPID_KEY", "  ");
  expect(isWebPushConfigured()).toBe(false);
  await expect(getPushToken()).rejects.toThrow("Web Push is not configured for this site");
  expect(getToken).not.toHaveBeenCalled();
});

it("detects when Web Push is configured", () => {
  vi.stubEnv("PROD", false);
  vi.stubEnv("VITE_FIREBASE_CONFIG", "{}");
  vi.stubEnv("VITE_FIREBASE_VAPID_KEY", "public-key");
  expect(isWebPushConfigured()).toBe(false);

  vi.stubEnv("PROD", true);
  vi.stubEnv("VITE_FIREBASE_CONFIG", "");
  expect(isWebPushConfigured()).toBe(false);

  vi.stubEnv("VITE_FIREBASE_CONFIG", "{}");
  vi.stubEnv("VITE_FIREBASE_VAPID_KEY", "public-key");
  expect(isWebPushConfigured()).toBe(true);
});

it("shows the Home notification prompt only when every guard passes", () => {
  const ready: PushPromptEligibility = {
    isInstalled: true,
    isConfirmed: true,
    isOnline: true,
    configured: true,
    supported: true,
    permission: "default",
    hasActiveWorker: true,
    pushEnabled: false,
    dismissed: false,
  };
  expect(shouldShowPushPrompt(ready)).toBe(true);
  expect(shouldShowPushPrompt({ ...ready, isInstalled: false })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, isConfirmed: false })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, isOnline: false })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, configured: false })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, supported: false })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, permission: null })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, permission: "granted" })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, permission: "denied" })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, hasActiveWorker: false })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, pushEnabled: true })).toBe(false);
  expect(shouldShowPushPrompt({ ...ready, dismissed: true })).toBe(false);
});

it("persists Home notification prompt dismissal safely", () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  });
  expect(isPushPromptDismissed()).toBe(false);
  dismissPushPrompt();
  expect(store.get(PUSH_PROMPT_DISMISSED_KEY)).toBe("1");
  expect(isPushPromptDismissed()).toBe(true);

  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  });
  expect(isPushPromptDismissed()).toBe(false);
  expect(() => dismissPushPrompt()).not.toThrow();
});

it("reads push support and permission safely when globals are absent or present", () => {
  expect(isPushSupported()).toBe(false);
  expect(getNotificationPermission()).toBeNull();

  const notification = { permission: "default" as NotificationPermission };
  vi.stubGlobal("window", { Notification: notification });
  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("navigator", { serviceWorker: {} });
  expect(isPushSupported()).toBe(true);
  expect(getNotificationPermission()).toBe("default");
});

it("registers with the configured public key and active PWA worker", async () => {
  vi.stubEnv("PROD", true);
  vi.stubEnv("VITE_FIREBASE_CONFIG", "{}");
  vi.stubEnv("VITE_FIREBASE_VAPID_KEY", " public-key ");
  const registration = { active: {} };
  const notification = { permission: "default", requestPermission: vi.fn().mockResolvedValue("granted") };
  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("window", { Notification: notification });
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registration } });
  await expect(getPushToken()).resolves.toBe("device-token");
  expect(notification.requestPermission).toHaveBeenCalledOnce();
  expect(getToken).toHaveBeenCalledWith("messaging", {
    vapidKey: "public-key",
    serviceWorkerRegistration: registration,
  });
});

it("maps each notification kind to specific push copy without repeating the app name", () => {
  const entries = Object.entries(PUSH_COPY_BY_KIND);
  expect(entries).toHaveLength(25);
  for (const [kind, copy] of entries) {
    expect(getPushNotificationCopy(kind)).toEqual(copy);
    expect(copy.title.toLowerCase()).not.toContain("billmates");
    expect(copy.body.toLowerCase()).not.toContain("billmates");
    expect(copy.body.toLowerCase()).not.toContain("new activity");
  }
  expect(getPushNotificationCopy(null)).toEqual(DEFAULT_PUSH_COPY);
  expect(getPushNotificationCopy("unknown_kind")).toEqual(DEFAULT_PUSH_COPY);
  expect(getPushNotificationCopy("toString")).toEqual(DEFAULT_PUSH_COPY);
  expect(DEFAULT_PUSH_COPY.title.toLowerCase()).not.toContain("billmates");
  expect(DEFAULT_PUSH_COPY.body.toLowerCase()).not.toContain("billmates");
});

it("resolves deep-link paths for every notification kind", () => {
  for (const kind of [
    "expense",
    "expense_edited",
    "expense_deleted",
    "expense_restored",
    "comment",
    "recurring_posted",
  ]) {
    expect(getNotificationPath({ kind, scopeId: "grp_trip", relatedId: "exp_1" })).toBe(
      "/app/groups/grp_trip?expense=exp_1",
    );
    expect(getNotificationPath({ kind, scopeId: "standalone_u1__u2", relatedId: "exp_2" })).toBe(
      "/app/activity?expense=exp_2",
    );
    expect(
      getNotificationPath({
        kind,
        scopeId: "standalone_u1__u2",
        relatedId: "exp_2",
        recipientUid: "u1",
      }),
    ).toBe("/app/friends/u2?expense=exp_2");
    expect(
      getNotificationPath({
        kind,
        scopeId: "standalone_u1__u2",
        relatedId: "exp_2",
        recipientUid: "u2",
      }),
    ).toBe("/app/friends/u1?expense=exp_2");
    expect(
      getNotificationPath({
        kind,
        scopeId: "standalone_u1__u2__u3",
        relatedId: "exp_2",
        recipientUid: "u1",
      }),
    ).toBe("/app/activity?expense=exp_2");
    expect(getNotificationPath({ kind, scopeId: "personal_u1", relatedId: "exp_3" })).toBe(
      "/app/activity?expense=exp_3",
    );
  }
  for (const kind of [
    "repayment",
    "repayment_edited",
    "repayment_deleted",
    "repayment_restored",
  ]) {
    expect(getNotificationPath({ kind, scopeId: "grp_trip", relatedId: "set_1" })).toBe(
      "/app/groups/grp_trip?settlement=set_1",
    );
    expect(getNotificationPath({ kind, scopeId: "standalone_u1__u2", relatedId: "set_2" })).toBe(
      "/app/activity?settlement=set_2",
    );
    expect(
      getNotificationPath({
        kind,
        scopeId: "standalone_u1__u2",
        relatedId: "set_2",
        recipientUid: "u1",
      }),
    ).toBe("/app/friends/u2?settlement=set_2");
    expect(
      getNotificationPath({
        kind,
        scopeId: "standalone_u1__u2",
        relatedId: "set_2",
        recipientUid: "u2",
      }),
    ).toBe("/app/friends/u1?settlement=set_2");
  }
  for (const kind of [
    "recurring_created",
    "recurring_edited",
    "recurring_paused",
    "recurring_resumed",
  ]) {
    expect(getNotificationPath({ kind, scopeId: "grp_trip", relatedId: "sch_1" })).toBe(
      "/app/groups/grp_trip/settings/recurring?schedule=sch_1",
    );
    expect(getNotificationPath({ kind, scopeId: "standalone_u1", relatedId: "sch_2" })).toBe(
      "/app/friends/u1/settings/recurring?schedule=sch_2",
    );
    expect(getNotificationPath({ kind, scopeId: null, relatedId: "sch_1" })).toBe("/app/activity");
  }
  for (const kind of ["recurring_ended", "recurring_deleted"]) {
    expect(getNotificationPath({ kind, scopeId: "grp_trip", relatedId: "sch_1" })).toBe(
      "/app/groups/grp_trip/settings/recurring",
    );
    expect(getNotificationPath({ kind, scopeId: "standalone_u1", relatedId: "sch_2" })).toBe(
      "/app/friends/u1/settings/recurring",
    );
    expect(getNotificationPath({ kind, scopeId: null, relatedId: "sch_1" })).toBe("/app/activity");
  }
  expect(getNotificationPath({ kind: "friend_request", scopeId: null, relatedId: "u1__u2" })).toBe(
    "/app/friends?tab=requests",
  );
  expect(getNotificationPath({ kind: "friend_accepted", scopeId: null, relatedId: "u1__u2" })).toBe(
    "/app/friends",
  );
  expect(
    getNotificationPath({
      kind: "friend_accepted",
      scopeId: null,
      relatedId: "u1__u2",
      recipientUid: "u1",
    }),
  ).toBe("/app/friends/u2");
  expect(getNotificationPath({ kind: "group_invite", scopeId: "grp_trip", relatedId: "inv_1" })).toBe(
    "/invite/inv_1",
  );
  expect(getNotificationPath({ kind: "group_invite", scopeId: "grp_trip", relatedId: null })).toBe(
    "/app/groups/grp_trip",
  );
  expect(getNotificationPath({ kind: "group_member_added", scopeId: "grp_trip", relatedId: null })).toBe(
    "/app/groups/grp_trip",
  );
  expect(getNotificationPath({ kind: "group_member_removed", scopeId: "grp_trip", relatedId: "u2" })).toBe(
    "/app/groups/grp_trip/settings/members",
  );
  expect(getNotificationPath({ kind: "group_member_left", scopeId: "grp_trip", relatedId: "u2" })).toBe(
    "/app/groups/grp_trip/settings/members",
  );
  expect(getNotificationPath({ kind: "group_archived", scopeId: "grp_trip", relatedId: null })).toBe(
    "/app/groups/grp_trip",
  );
  expect(getNotificationPath({ kind: "group_unarchived", scopeId: "grp_trip", relatedId: null })).toBe(
    "/app/groups/grp_trip",
  );
  expect(getNotificationPath({ kind: "guest_claimed", scopeId: "grp_trip", relatedId: "guest_1" })).toBe(
    "/app/groups/grp_trip/settings/members",
  );
  expect(getNotificationPath({ kind: "guest_claimed", scopeId: null, relatedId: "guest_1" })).toBe(
    "/app/friends",
  );
  expect(getNotificationPath({ kind: "unknown_kind", scopeId: null, relatedId: null })).toBe("/app/activity");
});

function loadPushWorker(clients: {
  matchAll: ReturnType<typeof vi.fn>;
  openWindow: ReturnType<typeof vi.fn>;
}) {
  const listeners = new Map<string, (event: unknown) => void>();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const self = {
    location: { origin: "https://billmates.example" },
    registration: { showNotification },
    clients,
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners.set(type, handler);
    },
  };
  const source = readFileSync(resolve(process.cwd(), "apps/web/public/push.js"), "utf8");
  runInNewContext(source, { self, URL });
  return { listeners, showNotification };
}

it("service worker attaches safe destination urls on push and navigates on notificationclick", async () => {
  const existing = {
    url: "https://billmates.example/app/home",
    navigate: vi.fn().mockResolvedValue({ focus: vi.fn().mockResolvedValue(undefined) }),
    focus: vi.fn().mockResolvedValue(undefined),
  };
  const matchAll = vi.fn().mockResolvedValue([existing]);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const { listeners, showNotification } = loadPushWorker({ matchAll, openWindow });

  const pushPromises: Promise<unknown>[] = [];
  listeners.get("push")!({
    data: {
      json: () => ({
        notification: { title: "New expense added", body: "Lunch in Trip." },
        data: { kind: "expense", scopeId: "grp_trip", relatedId: "exp_99", url: "https://evil.example/phish" },
      }),
    },
    waitUntil: (p: Promise<unknown>) => pushPromises.push(p),
  });
  await Promise.all(pushPromises);
  expect(showNotification).toHaveBeenCalledWith(
    "New expense added",
    expect.objectContaining({
      body: "Lunch in Trip.",
      data: expect.objectContaining({ url: "/app/groups/grp_trip?expense=exp_99" }),
    }),
  );

  const close = vi.fn();
  const clickPromises: Promise<unknown>[] = [];
  listeners.get("notificationclick")!({
    notification: { close, data: { url: "/app/groups/grp_trip?expense=exp_99" } },
    waitUntil: (p: Promise<unknown>) => clickPromises.push(p),
  });
  await Promise.all(clickPromises);
  expect(close).toHaveBeenCalledOnce();
  expect(existing.navigate).toHaveBeenCalledWith("https://billmates.example/app/groups/grp_trip?expense=exp_99");
  expect(openWindow).not.toHaveBeenCalled();

  // A second click must reopen the details even when the worker still sees
  // the initial client URL after the first dialog was dismissed.
  existing.url = "https://billmates.example/app/groups/grp_trip?expense=exp_99";
  listeners.get("notificationclick")!({
    notification: { close, data: { url: "/app/groups/grp_trip?expense=exp_99" } },
    waitUntil: (p: Promise<unknown>) => clickPromises.push(p),
  });
  await Promise.all(clickPromises);
  expect(existing.navigate).toHaveBeenCalledTimes(2);
  expect(existing.focus).not.toHaveBeenCalled();

  const emptyWorker = loadPushWorker({
    matchAll: vi.fn().mockResolvedValue([]),
    openWindow,
  });
  const openPromises: Promise<unknown>[] = [];
  emptyWorker.listeners.get("notificationclick")!({
    notification: { close: vi.fn(), data: { kind: "friend_request" } },
    waitUntil: (p: Promise<unknown>) => openPromises.push(p),
  });
  await Promise.all(openPromises);
  expect(openWindow).toHaveBeenCalledWith("https://billmates.example/app/friends?tab=requests");

  const schedExisting = {
    url: "https://billmates.example/app/groups/grp_trip/settings/recurring?schedule=sch_1",
    navigate: vi.fn().mockResolvedValue({ focus: vi.fn().mockResolvedValue(undefined) }),
    focus: vi.fn().mockResolvedValue(undefined),
  };
  const scheduleWorker = loadPushWorker({
    matchAll: vi.fn().mockResolvedValue([schedExisting]),
    openWindow,
  });
  const schedPromises: Promise<unknown>[] = [];
  scheduleWorker.listeners.get("notificationclick")!({
    notification: {
      close: vi.fn(),
      data: { kind: "recurring_edited", scopeId: "grp_trip", relatedId: "sch_1" },
    },
    waitUntil: (p: Promise<unknown>) => schedPromises.push(p),
  });
  await Promise.all(schedPromises);
  expect(schedExisting.navigate).toHaveBeenCalledWith(
    "https://billmates.example/app/groups/grp_trip/settings/recurring?schedule=sch_1",
  );
  expect(schedExisting.focus).not.toHaveBeenCalled();
  // Verify fallback path matching for all kinds without data.url
  const workerFallback = loadPushWorker({
    matchAll: vi.fn().mockResolvedValue([]),
    openWindow,
  });
  openWindow.mockClear();
  const fallbackPromises: Promise<unknown>[] = [];
  for (const kind of Object.keys(PUSH_COPY_BY_KIND)) {
    const sample = {
      kind,
      scopeId:
        kind === "friend_request" || kind === "friend_accepted"
          ? null
          : "grp_trip",
      relatedId: "id_1",
    };
    workerFallback.listeners.get("notificationclick")!({
      notification: { close: vi.fn(), data: sample },
      waitUntil: (p: Promise<unknown>) => fallbackPromises.push(p),
    });
  }
  await Promise.all(fallbackPromises);
  expect(openWindow.mock.calls.map(([u]) => u)).toEqual(
    Object.keys(PUSH_COPY_BY_KIND).map(
      (kind) =>
        "https://billmates.example" +
        getNotificationPath({
          kind,
          scopeId:
            kind === "friend_request" || kind === "friend_accepted"
              ? null
              : "grp_trip",
          relatedId: "id_1",
        }),
    ),
  );
});
