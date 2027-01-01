import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { Spinner } from "../common/ActionButton";
import { isStandaloneDisplayMode } from "../common/sessionHint";
import { useAppShell } from "../components/AppShell";
import { useOffline } from "../offline/OfflineContext";
import { isWebPushConfigured } from "./push";
import {
  dismissPushPrompt,
  getNotificationPermission,
  isPushPromptDismissed,
  isPushSupported,
  shouldShowPushPrompt,
} from "./pushPrompt";

const card =
  "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6";
const button =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-60";

export function NotificationPromptBanner() {
  const { preview, push } = useAppShell();
  const { isOnline } = useOffline();
  const { pushEnabled, pushBusy, pushStatus, pushError, handleToggleWebPush } = push;
  const isInstalled = isStandaloneDisplayMode();
  const configured = isWebPushConfigured();
  const supported = isPushSupported();

  const [dismissed, setDismissed] = useState(() => isPushPromptDismissed());
  const [hasActiveWorker, setHasActiveWorker] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | null>(() =>
    getNotificationPermission(),
  );

  useEffect(() => {
    if (!supported) return;
    function syncPermission() {
      setPermission(getNotificationPermission());
    }
    syncPermission();
    document.addEventListener("visibilitychange", syncPermission);
    return () => document.removeEventListener("visibilitychange", syncPermission);
  }, [supported, pushBusy]);

  useEffect(() => {
    if (!isInstalled || preview || !isOnline || !configured || !supported || dismissed || pushEnabled) {
      return;
    }
    if (permission !== "default") return;
    let cancelled = false;
    async function checkWorker() {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!cancelled) setHasActiveWorker(Boolean(registration?.active));
      } catch {
        if (!cancelled) setHasActiveWorker(false);
      }
    }
    void checkWorker();
    navigator.serviceWorker.addEventListener("controllerchange", checkWorker);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", checkWorker);
    };
  }, [isInstalled, preview, isOnline, configured, supported, dismissed, pushEnabled, permission]);

  const eligible = shouldShowPushPrompt({
    isInstalled,
    isConfirmed: !preview,
    isOnline,
    configured,
    supported,
    permission,
    hasActiveWorker,
    pushEnabled,
    dismissed,
  });

  const showOutcome =
    attempted && !dismissed && (pushBusy || Boolean(pushStatus) || Boolean(pushError));

  if (!eligible && !showOutcome) return null;

  if (attempted && !pushBusy && permission === "granted" && pushStatus) {
    return (
      <aside aria-label="Notifications" className={card}>
        <p role="status" className="flex items-center gap-2 text-sm font-semibold text-[var(--bm-positive)]">
          <Bell size={16} aria-hidden="true" />
          <span>{pushStatus}</span>
        </p>
        <button
          type="button"
          className={button + " hover:bg-[var(--bm-surface-subtle)]"}
          onClick={() => setDismissed(true)}
        >
          Dismiss
        </button>
      </aside>
    );
  }

  if (attempted && !pushBusy && permission === "denied") {
    return (
      <aside aria-label="Notifications" className={card}>
        <div className="min-w-0 flex-1 space-y-1">
          <p role="alert" className="flex items-center gap-2 text-sm font-semibold">
            <Bell size={16} aria-hidden="true" />
            <span>Notifications are blocked</span>
          </p>
          <p className="text-xs text-[var(--bm-text-muted)]">
            Allow notifications in your device or browser settings to get alerts on this installation.
          </p>
        </div>
        <button
          type="button"
          className={button + " hover:bg-[var(--bm-surface-subtle)]"}
          onClick={() => setDismissed(true)}
        >
          Dismiss
        </button>
      </aside>
    );
  }

  async function handleEnable() {
    setAttempted(true);
    await handleToggleWebPush();
    setPermission(getNotificationPermission());
  }

  function handleNotNow() {
    dismissPushPrompt();
    setDismissed(true);
  }

  return (
    <aside aria-label="Notifications" className={card}>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Bell size={16} aria-hidden="true" />
          <span>Turn on notifications</span>
        </p>
        <p className="text-xs text-[var(--bm-text-muted)]">
          Get alerts on this device for shared expenses, repayments and comments.
        </p>
        {attempted && pushError ? (
          <p role="alert" className="text-xs text-[var(--bm-negative)]">
            {pushError}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={pushBusy}
          aria-busy={pushBusy || undefined}
          className={button + " bg-[var(--bm-accent)] text-[var(--bm-on-accent)]"}
          onClick={() => void handleEnable()}
        >
          {pushBusy ? <Spinner size={13} /> : null}
          <span>{pushBusy ? "Enabling…" : "Enable notifications"}</span>
        </button>
        <button
          type="button"
          disabled={pushBusy}
          className={button + " hover:bg-[var(--bm-surface-subtle)]"}
          onClick={handleNotNow}
        >
          Not now
        </button>
      </div>
    </aside>
  );
}
