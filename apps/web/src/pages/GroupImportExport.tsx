import { Download, FileSpreadsheet, Play, Upload } from "lucide-react";
import { ActionIcon, Spinner } from "../common/ActionButton";
import { ImportPreview } from "../components/ImportPreview";
import { useGroupMigrationModalModel } from "../components/useGroupMigrationModalModel";

export function GroupImportExport(props: Parameters<typeof useGroupMigrationModalModel>[0]) {
  const model = useGroupMigrationModalModel(props);
  if (!model) return null;
  const {
    group,
    isActiveMember,
    fileName,
    content,
    preview,
    activeJob,
    success,
    busy,
    exportBusy,
    exportStatus,
    error,
    runPreview,
    handleFilePicked,
    handleResumeJob,
    handleExport,
  } = model;
  return (
    <div className="space-y-4 border-t border-[var(--bm-border)] pt-5">
      <div>
        <h2 className="text-lg font-bold">Import & export</h2>
        <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
          Export portable JSON/CSV backups or preview and import Splitwise CSV and BillMates files.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-negative)]"
        >
          {error}
        </div>
      ) : null}

      {/* Export section */}
      <section className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold">Export group ledger</h3>
            <p className="text-xs text-[var(--bm-text-muted)]">
              Preserves exact minor-unit amounts, split rules and source IDs. Excludes credentials and
              private attachments.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exportBusy !== null}
              aria-busy={exportBusy === "json" || undefined}
              onClick={() => void handleExport("json")}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3.5 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
            >
              <ActionIcon icon={Download} loading={exportBusy === "json"} size={14} />
              <span>{exportBusy === "json" ? "Exporting…" : "Export JSON"}</span>
            </button>
            <button
              type="button"
              disabled={exportBusy !== null}
              aria-busy={exportBusy === "csv" || undefined}
              onClick={() => void handleExport("csv")}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3.5 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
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
      </section>

      {success && (
        <p role="status" className="text-sm font-semibold text-[var(--bm-positive)]">
          Imported successfully
        </p>
      )}

      {/* Active / Resumable Import Job status */}
      {activeJob ? (
        <section className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">Import job · {activeJob.status.toUpperCase()}</h3>
              <p className="text-xs text-[var(--bm-text-muted)]">
                Imported {activeJob.importedCount} · Replayed {activeJob.replayedCount} · Held{" "}
                {activeJob.heldCount} · Skipped {activeJob.skippedCount} · Invalid {activeJob.invalidCount}
                {activeJob.failedCount > 0 ? ` · Failed ${activeJob.failedCount}` : ""}
              </p>
            </div>
            {activeJob.status !== "completed" && !group.archived && isActiveMember ? (
              <button
                type="button"
                disabled={busy}
                aria-busy={busy || undefined}
                onClick={() => void handleResumeJob()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                style={{
                  backgroundColor: "var(--bm-accent)",
                  color: "var(--bm-on-accent)",
                }}
              >
                <ActionIcon icon={Play} loading={busy} size={14} />
                <span>{busy ? "Processing…" : "Resume import"}</span>
              </button>
            ) : null}
          </div>
          {activeJob.lastError ? (
            <p className="text-xs text-[var(--bm-negative)]">Last error: {activeJob.lastError}</p>
          ) : null}
        </section>
      ) : null}

      {/* Import section */}
      <section className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Import expenses</h3>
          {!group.archived && isActiveMember ? (
            <label className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3.5 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer">
              <Upload size={14} aria-hidden="true" />
              <span>{fileName ? `File: ${fileName}` : "Choose CSV / JSON"}</span>
              <input
                type="file"
                aria-label="Choose CSV / JSON"
                disabled={busy}
                className="sr-only"
                accept=".csv,.json,text/csv,application/json"
                onChange={(e) => {
                  void handleFilePicked(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
            </label>
          ) : null}
        </div>

        {group.archived || !isActiveMember ? (
          <p className="text-xs text-[var(--bm-text-muted)]">
            {group.archived
              ? "This group is archived and read-only. Unarchive it before importing."
              : "Only active group members can import expenses."}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !content.trim()}
              aria-busy={busy || undefined}
              onClick={() => void runPreview()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-4 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
            >
              {busy ? <Spinner size={13} /> : null}
              <span>{busy ? "Analyzing…" : "Preview import"}</span>
            </button>
          </div>
        )}
      </section>

      {/* Preview results */}
      {preview ? <ImportPreview model={model} /> : null}
    </div>
  );
}
