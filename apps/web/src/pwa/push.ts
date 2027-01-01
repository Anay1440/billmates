import { getServices } from "../firebase";

export function isWebPushConfigured(): boolean {
  return Boolean(
    import.meta.env.PROD &&
      import.meta.env.VITE_FIREBASE_CONFIG &&
      import.meta.env.VITE_FIREBASE_VAPID_KEY?.trim(),
  );
}

export async function getPushToken(requestPermission = true): Promise<string> {
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY?.trim();
  if (!isWebPushConfigured() || !vapidKey) {
    throw new Error("Web Push is not configured for this site. Reinstalling won’t help. Your inbox still works.");
  }
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    throw new Error("This browser does not support Web Push.");
  }
  const permission =
    requestPermission && Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (permission !== "granted") throw new Error("Browser notification permission was denied.");
  const { getMessaging, getToken, isSupported } = await import("firebase/messaging");
  if (!(await isSupported())) throw new Error("This browser does not support Web Push.");
  const serviceWorkerRegistration = await navigator.serviceWorker.getRegistration();
  if (!serviceWorkerRegistration?.active) throw new Error("Reload BillMates before enabling Web Push.");
  return getToken(getMessaging(getServices().auth.app), { vapidKey, serviceWorkerRegistration });
}
