import { ArrowLeft, ChevronRight, Download, FileSpreadsheet } from "lucide-react";
import { ManageStorage } from "./ManageStorage";
import { Link, useSearchParams } from "react-router";
import { ActionIcon } from "../common/ActionButton";
import { AppearanceControls } from "../components/AppearanceControls";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { AccountSettings } from "./AccountSettings";
import { AssistantSettings } from "./AssistantSettings";
import { DeviceSettings } from "./DeviceSettings";
import { ProfileSettings } from "./ProfileSettings";
import { sections } from "./SettingsPageShared";
import { useSettingsPageModel } from "./useSettingsPageModel";

export function SettingsPage() {
  const model = useSettingsPageModel();
  const [params] = useSearchParams();
  if (model.section === "device" && params.has("storage"))
    return <ManageStorage key={model.account.uid} />;
  const {
    section,
    navigate,
    signOutUser,
    pendingDrafts,
    clearCurrentUserOfflineData,
    accent,
    appearance,
    resolvedDark,
    appearanceStatus,
    signOutWarnOpen,
    setSignOutWarnOpen,
    exportBusy,
    exportStatus,
    exportError,
    handleExportAccount,
    handleAccentChange,
    handleAppearanceChange,
  } = model;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {section ? (
        <Link className="bm-back" to="/app/settings">
          <ArrowLeft size={16} />
          All settings
        </Link>
      ) : (
        <>
          <h1 className="text-2xl font-bold tracking-tight">Profile &amp; Settings</h1>
          <nav aria-label="Settings" className="bm-directory">
            {sections.map(([id, label, Icon, hint]) => (
              <Link key={id} to={"?section=" + id}>
                <span className="bm-icon">
                  <Icon size={20} />
                </span>
                <span className="flex-1">
                  <strong className="block">{label}</strong>
                  <span className="text-xs text-[var(--bm-text-muted)]">{hint}</span>
                </span>
                <ChevronRight size={18} />
              </Link>
            ))}
          </nav>
        </>
      )}
      {section === "profile" && <ProfileSettings model={model} />}
      {section === "appearance" && (
        <>
          <section
            aria-labelledby="settings-appearance-heading"
            className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h1 id="settings-appearance-heading" className="text-base font-bold">
                Appearance
              </h1>
              {appearanceStatus ? (
                <span role="status" className="text-xs font-medium text-[var(--bm-positive)]">
                  {appearanceStatus}
                </span>
              ) : null}
            </div>
            <div className="mt-4">
              <AppearanceControls
                accent={accent}
                appearance={appearance}
                resolvedDark={resolvedDark}
                onAccentChange={(next) => void handleAccentChange(next)}
                onAppearanceChange={(next) => void handleAppearanceChange(next)}
              />
            </div>
          </section>
        </>
      )}
      {section === "apps" && <AssistantSettings model={model} />}
      {section === "device" && <DeviceSettings model={model} />}
      {section === "export" && (
        <>
          <section
            aria-labelledby="settings-export-heading"
            className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 id="settings-export-heading" className="text-base font-bold">
                  Export your data
                </h1>
                <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
                  Download your authorized groups, expenses and repayments in BillMates JSON or CSV format
                  without credentials or private receipts.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={exportBusy !== null}
                  aria-busy={exportBusy === "json" || undefined}
                  onClick={() => void handleExportAccount("json")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
                >
                  <ActionIcon icon={Download} loading={exportBusy === "json"} size={14} />
                  <span>{exportBusy === "json" ? "Exporting…" : "Export JSON"}</span>
                </button>
                <button
                  type="button"
                  disabled={exportBusy !== null}
                  aria-busy={exportBusy === "csv" || undefined}
                  onClick={() => void handleExportAccount("csv")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
                >
                  <ActionIcon icon={FileSpreadsheet} loading={exportBusy === "csv"} size={14} />
                  <span>{exportBusy === "csv" ? "Exporting…" : "Export CSV"}</span>
                </button>
              </div>
            </div>
            {exportStatus ? (
              <p role="status" className="text-xs text-[var(--bm-positive)]">
                {exportStatus}
              </p>
            ) : null}
            {exportError ? (
              <p role="alert" className="text-xs text-[var(--bm-negative)]">
                {exportError}
              </p>
            ) : null}
          </section>
        </>
      )}
      {section === "account" && <AccountSettings model={model} />}

      <ConfirmDialog
        open={signOutWarnOpen}
        title="Unsynced offline expenses"
        description={`You have ${pendingDrafts.length} offline expense draft(s) waiting to sync. Signing out clears your local offline drafts and cache for this account on this browser.`}
        confirmLabel="Discard offline drafts & sign out"
        onConfirm={() => {
          void (async () => {
            await clearCurrentUserOfflineData();
            setSignOutWarnOpen(false);
            await signOutUser();
            navigate("/", { replace: true });
          })();
        }}
        onCancel={() => setSignOutWarnOpen(false)}
      />
    </div>
  );
}
