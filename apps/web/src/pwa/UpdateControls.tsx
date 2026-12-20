import { RefreshCw } from "lucide-react";
import { useState } from "react";
import {
  applyUpdate,
  checkForUpdates,
  isApplying,
  useUpdateStatus,
} from "./updates";

const messages = {
  unsupported: "Update checks are unavailable in this browser.",
  checking: "Checking for updates…",
  current: "You’re up to date.",
  failed: "Couldn’t check for updates. Try again.",
  offline: "Connect to the internet to check for updates.",
  ready: "A BillMates update is ready.",
  applying: "Updating BillMates…",
  slow: "Still updating. This can take a little longer.",
  stalled: "The update is taking longer than expected. You can try again.",
  retry: "Couldn’t apply the update. Try again.",
  reload: "Reload to use the latest BillMates.",
};

const dismissalKey = "billmates-update-dismissed";
const card =
  "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6";
const button =
  "min-h-11 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-60";

function UpdateAction({ busy }: { busy: boolean }) {
  return (
    <button
      type="button"
      className={button + " bg-[var(--bm-accent)] text-[var(--bm-on-accent)]"}
      disabled={busy}
      onClick={applyUpdate}
    >
      {busy ? "Updating…" : "Update now"}
    </button>
  );
}

function hasUpdate(status: keyof typeof messages) {
  return (
    isApplying(status) ||
    ["ready", "stalled", "retry", "reload"].includes(status)
  );
}

export function UpdateBanner() {
  const status = useUpdateStatus();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return !!sessionStorage.getItem(dismissalKey);
    } catch {
      return false;
    }
  });
  if (dismissed || !hasUpdate(status)) return null;
  const busy = isApplying(status);
  return (
    <aside className={card} aria-label="App update">
      <p
        role="status"
        className="flex items-center gap-2 text-sm font-semibold"
      >
        <RefreshCw size={16} aria-hidden="true" />
        {messages[status]}
      </p>
      <div className="flex items-center gap-1">
        <UpdateAction busy={busy} />
        <button
          type="button"
          disabled={busy}
          className={button + " hover:bg-[var(--bm-surface-subtle)]"}
          onClick={() => {
            setDismissed(true);
            try {
              sessionStorage.setItem(dismissalKey, "1");
            } catch {
              /* Keep the in-memory dismissal when storage is disabled. */
            }
          }}
        >
          Later
        </button>
      </div>
    </aside>
  );
}

export function VersionSettings() {
  const status = useUpdateStatus();
  return (
    <section aria-labelledby="app-version" className={card}>
      <div>
        <h2 id="app-version" className="text-base font-bold">
          App version
        </h2>
        <p className="mt-1 text-sm">
          BillMates {import.meta.env.VITE_APP_VERSION}
        </p>
        <p role="status" className="mt-1 text-xs text-[var(--bm-text-muted)]">
          {messages[status]}
        </p>
      </div>
      {hasUpdate(status) ? (
        <UpdateAction busy={isApplying(status)} />
      ) : (
        <button
          type="button"
          className={
            button +
            " border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)]"
          }
          disabled={status === "checking" || status === "unsupported"}
          onClick={checkForUpdates}
        >
          Check for updates
        </button>
      )}
    </section>
  );
}
