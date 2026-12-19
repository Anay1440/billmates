import { afterEach, expect, it, vi } from "vitest";
import { getPushToken } from "../../apps/web/src/pwa/push";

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
  await expect(getPushToken()).rejects.toThrow("Web Push is not configured for this site");
  expect(getToken).not.toHaveBeenCalled();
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
