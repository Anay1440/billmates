import { Link } from "react-router";
import { Bell, HardDrive, ChevronRight, CheckCircle2, Download } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import { InstallStepsList } from "../components/InstallGuide";
import { VersionSettings } from "../pwa/UpdateControls";
import type { SettingsPageModel } from "./useSettingsPageModel";

export function DeviceSettings({ model }: { model: SettingsPageModel }) {
  const {
    pushEnabled,
    canInstall,
    isInstalled,
    promptInstall,
    showInstallSteps,
    setShowInstallSteps,
    pushBusy,
    pushStatus,
    pushError,
    handleToggleWebPush,
  } = model;
  return (
    <>
      <div className="bm-directory">
        <Link to="?section=device&storage=1">
          <span className="bm-icon"><HardDrive size={20} /></span>
          <span className="flex-1">
            <strong className="block">Manage storage</strong>
            <span className="text-xs text-[var(--bm-text-muted)]">Review offline usage and clear saved history</span>
          </span>
          <ChevronRight size={18} />
        </Link>
      </div>
      <section
        aria-labelledby="settings-notifications-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 id="settings-notifications-heading" className="flex items-center gap-2 text-base font-bold">
              <Bell size={16} aria-hidden="true" />
              <span>Notifications & Web Push</span>
            </h1>
            <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
              Get alerts on this device for shared expenses, repayments and comments.
              On iPhone, enable alerts from the Home Screen app.
            </p>
          </div>
          <button
            type="button"
            disabled={pushBusy}
            aria-busy={pushBusy || undefined}
            onClick={() => void handleToggleWebPush()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            {pushBusy ? <Spinner size={13} /> : null}
            <span>{pushBusy ? "Updating…" : pushEnabled ? "Disable Web Push" : "Enable Web Push"}</span>
          </button>
        </div>
        {pushStatus ? (
          <p role="status" className="text-xs text-[var(--bm-positive)]">
            {pushStatus}
          </p>
        ) : null}
        {pushError ? (
          <p role="alert" className="text-xs text-[var(--bm-negative)]">
            {pushError}
          </p>
        ) : null}
      </section>
      <section
        aria-labelledby="settings-pwa-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="settings-pwa-heading" className="text-base font-bold">
              Install BillMates app
            </h2>
            <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
              {isInstalled
                ? "BillMates is installed on this device with offline support."
                : "Install as a PWA for offline expense entry and quick home-screen access."}
            </p>
          </div>
          {canInstall ? (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              <Download size={14} aria-hidden="true" />
              <span>Install app</span>
            </button>
          ) : isInstalled ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--bm-positive)]">
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>Installed</span>
            </span>
          ) : (
            <button
              type="button"
              aria-expanded={showInstallSteps}
              aria-controls="settings-pwa-steps"
              onClick={() => setShowInstallSteps((current) => !current)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              <Download size={14} aria-hidden="true" />
              <span>{showInstallSteps ? "Hide steps" : "How to install"}</span>
            </button>
          )}
        </div>
        {!canInstall && !isInstalled && showInstallSteps ? (
          <div
            id="settings-pwa-steps"
            className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-4"
          >
            <InstallStepsList />
          </div>
        ) : null}
      </section>
      <VersionSettings />
    </>
  );
}
