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
    cancelPreview,
    preview,
    activeJob,
    success,
    busy,
    exportBusy,
    exportStatus,
    error,
    handleFilePicked,
    handleResumeJob,
    handleExport,
  } = model;
  return (
    <div className="space-y-4 border-t border-[var(--bm-border)] pt-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{preview ? "Import expenses" : "Import & export"}</h2>
        {preview && (
          <button
            type="button"
            disabled={busy}
            onClick={cancelPreview}
            className="min-h-11 cursor-pointer px-2 text-sm font-semibold text-[var(--bm-text-muted)]"
          >
            Cancel
          </button>
        )}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-negative)]"
        >
          {error}
        </div>
      ) : null}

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

      {preview ? (
        <ImportPreview model={model} />
      ) : (
        <>
          <section className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-4 py-6 text-center">
            <span className="rounded-2xl bg-[var(--bm-accent-soft)] p-3 text-[var(--bm-accent)]">
              <Upload size={22} aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base font-bold">Import expenses</h3>
              <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
                {group.archived
                  ? "Unarchive this group before importing."
                  : !isActiveMember
                    ? "Only active group members can import expenses."
                    : "Preview a Splitwise CSV or a BillMates CSV or JSON backup before importing."}
              </p>
            </div>
            {!group.archived && isActiveMember && (
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-[var(--bm-accent)] px-5 text-sm font-semibold text-[var(--bm-on-accent)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--bm-accent)]">
                {busy && !activeJob ? (
                  <>
                    <Spinner size={15} />
                    Analyzing…
                  </>
                ) : (
                  "Choose CSV / JSON"
                )}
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
            )}
            {fileName && !activeJob && (
              <span className="max-w-full truncate text-xs text-[var(--bm-text-muted)]">{fileName}</span>
            )}
          </section>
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
        </>
      )}
    </div>
  );
}
