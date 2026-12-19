import { doc, getDocFromServer } from "firebase/firestore";
import { useEffect, useState } from "react";
import { formatFirebaseError } from "../common/authHelpers";
import { registerPushDevice, unregisterPushDevice } from "../context/collaborationCommands";
import { getServices } from "../firebase";
import { getPushToken } from "./push";

const key = "billmates.pushDeviceId";

export function useDevicePush(uid: string | undefined, optedIn: boolean) {
  const [enabled, setEnabled] = useState(false);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pushError, setError] = useState<string | null>(null);
  const [pushStatus, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!pushStatus) return;
    const timer = window.setTimeout(() => setStatus(null), 5000);
    return () => window.clearTimeout(timer);
  }, [pushStatus]);

  useEffect(() => {
    if (!uid || !optedIn || saving) return;
    let cancelled = false;
    let running = false;
    async function check() {
      if (!uid || running || document.hidden || !navigator.onLine) return;
      running = true;
      setChecking(true);
      try {
        const deviceId = localStorage.getItem(key);
        if (!deviceId || !("Notification" in window) || Notification.permission !== "granted") {
          setEnabled(false);
          return;
        }
        const { db, auth } = getServices();
        const device = await getDocFromServer(doc(db, "users", uid, "devices", deviceId));
        if (cancelled) return;
        if (!device.exists()) {
          setEnabled(false);
          return;
        }
        const token = await getPushToken(false);
        if (cancelled || auth.currentUser?.uid !== uid) return;
        const registered =
          token === device.get("token") ||
          (
            await registerPushDevice({
              deviceId,
              token,
              platform: "web",
              pushOptIn: true,
              refreshOnly: true,
            })
          ).registered;
        if (!cancelled) {
          setEnabled(registered);
          setError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setEnabled(false);
          setStatus(null);
          setError(formatFirebaseError(error));
        }
      } finally {
        running = false;
        if (!cancelled) setChecking(false);
      }
    }
    void check();
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      cancelled = true;
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [uid, optedIn, saving]);

  async function handleToggleWebPush() {
    setError(null);
    setStatus(null);
    setSaving(true);
    try {
      const deviceId =
        localStorage.getItem(key) || "web_" + crypto.getRandomValues(new Uint32Array(4)).join("_");
      localStorage.setItem(key, deviceId);
      if (enabled && optedIn) {
        await unregisterPushDevice({ deviceId, disablePushOptIn: false });
        setEnabled(false);
        setStatus("Web Push disabled on this device.");
      } else {
        const token = await getPushToken();
        if (getServices().auth.currentUser?.uid !== uid) return;
        await registerPushDevice({ deviceId, token, platform: "web", pushOptIn: true });
        setEnabled(true);
        setStatus("Web Push enabled on this device.");
      }
    } catch (error) {
      setError(formatFirebaseError(error));
    } finally {
      setSaving(false);
    }
  }

  return {
    pushEnabled: enabled && optedIn,
    pushBusy: saving || (checking && optedIn),
    pushStatus,
    pushError,
    handleToggleWebPush,
  };
}
