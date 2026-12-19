import { Smartphone } from "lucide-react";
import { usePwaInstall } from "../common/usePwaInstall";

export function InstallStepsList() {
  return (
    <div className="space-y-2 text-sm text-[var(--bm-text-muted)]">
      <ul className="space-y-2">
        <li>
          <strong className="text-[var(--bm-text)]">Android</strong> — In Chrome,
          open the menu and choose Add to Home screen, then Install.
        </li>
        <li>
          <strong className="text-[var(--bm-text)]">iPhone or iPad</strong> — In
          Safari, tap Share, then Add to Home Screen. Enable Open as Web App if
          offered and tap Add.
        </li>
        <li>
          <strong className="text-[var(--bm-text)]">Desktop</strong> — In Chrome
          or Edge, select the install icon in the address bar and confirm.
        </li>
      </ul>
      <p className="mt-2">
        If installation is unavailable, keep using this browser. Open your group
        online before adding drafts offline.
      </p>
    </div>
  );
}

export function InstallGuide() {
  const { canInstall, isInstalled, promptInstall } = usePwaInstall();
  return (
    <article className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5">
      <Smartphone
        size={20}
        className="text-[var(--bm-accent)]"
        aria-hidden="true"
      />
      <h2 className="mt-3 text-base font-bold">Install as a web app</h2>
      <p className="mt-1.5 text-sm text-[var(--bm-text-muted)]">
        Add BillMates to your phone home screen or desktop browser for offline
        expense drafts, automatic sync and custom themes.
      </p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer py-2 font-bold text-[var(--bm-accent)]">
          Installation steps
        </summary>
        <InstallStepsList />
      </details>
      {canInstall ? (
        <button
          type="button"
          onClick={() => void promptInstall()}
          className="mt-3 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: "var(--bm-accent)",
            color: "var(--bm-on-accent)",
          }}
        >
          Install BillMates
        </button>
      ) : isInstalled ? (
        <span className="mt-3 inline-block text-xs font-semibold text-[var(--bm-positive)]">
          Installed on this device
        </span>
      ) : null}
    </article>
  );
}
