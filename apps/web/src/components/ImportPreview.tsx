import { formatMinorUnits } from "@billmates/core";
import { useState } from "react";
import { Spinner } from "../common/ActionButton";
import { FORMAT_LABELS } from "./GroupMigrationModalShared";
import { Select, SelectItem } from "../common/Controls";
import type { GroupMigrationModalModel } from "./useGroupMigrationModalModel";

export function ImportPreview({ model }: { model: GroupMigrationModalModel }) {
  const {
    group,
    isActiveMember,
    content,
    participantMappings,
    preview,
    setPreview,
    assumeSinglePayer,
    setAssumeSinglePayer,
    busy,
    activeMembers,
    runPreview,
    handleMappingChange,
    handleCommitImport,
  } = model;
  const [visible, setVisible] = useState({ held: true, invalid: true, skipped: true, ready: false });
  if (!preview) return null;
  const rows = preview.rows.filter((row) => visible[row.status]);
  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-[var(--bm-accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--bm-accent)]">
            Detected: {FORMAT_LABELS[preview.format]}
          </span>
          <span className="text-xs text-[var(--bm-text-muted)]">
            {preview.counts.ready} ready · {preview.counts.held} held · {preview.counts.invalid} invalid ·{" "}
            {preview.counts.skipped} skipped
            {preview.counts.duplicates > 0 ? ` · ${preview.counts.duplicates} duplicate candidate(s)` : ""}
          </span>
        </div>

        {preview.format === "splitwise_csv" && (
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              disabled={busy}
              checked={assumeSinglePayer}
              onChange={(e) => {
                const checked = e.target.checked;
                setAssumeSinglePayer(checked);
                setPreview(null);
                void runPreview(content, participantMappings, checked);
              }}
            />
            Assume one payer when only one person has a positive balance. Splitwise gives net amounts only.
            Uncheck to keep payer and shares unknown.
          </label>
        )}
        {preview.unresolvedParticipants.length > 0 ? (
          <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-3 space-y-2">
            <div className="text-xs font-bold">
              Map unresolved participants ({preview.unresolvedParticipants.length})
            </div>
            {preview.unresolvedParticipants.map((up) => {
              const current = participantMappings[up.rawName];
              const selectedVal = !current
                ? "unset"
                : current.kind === "existing"
                  ? `existing:${current.personId}`
                  : current.kind === "guest"
                    ? `guest:${current.displayName}`
                    : "ignore";
              return (
                <div key={up.rawName} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-semibold">{up.rawName}</span>
                    <span className="ml-2 text-[var(--bm-text-muted)]">{up.reason}</span>
                  </div>
                  <Select
                    disabled={busy}
                    aria-label={`Map participant ${up.rawName}`}
                    value={selectedVal}
                    onValueChange={(next) => {
                      const val = next;
                      if (val === "unset") {
                        void handleMappingChange(up.rawName, null);
                      } else if (val === "ignore") {
                        void handleMappingChange(up.rawName, {
                          kind: "ignore",
                        });
                      } else if (val.startsWith("guest:")) {
                        void handleMappingChange(up.rawName, {
                          kind: "guest",
                          displayName: val.slice(6),
                        });
                      } else if (val.startsWith("existing:")) {
                        void handleMappingChange(up.rawName, {
                          kind: "existing",
                          personId: val.slice(9),
                        });
                      }
                    }}
                    className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-1.5 text-xs"
                  >
                    <SelectItem value="unset">Choose mapping…</SelectItem>
                    {activeMembers.map((m) => (
                      <SelectItem key={m.personId} value={`existing:${m.personId}`}>
                        {m.displayName}
                        {m.username ? ` (@${m.username})` : ""}
                        {up.matchingPersonIds.includes(m.personId) ? " [Match]" : ""}
                      </SelectItem>
                    ))}
                    <SelectItem value={`guest:${up.rawName}`}>+ Create guest “{up.rawName}”</SelectItem>
                    <SelectItem value="ignore">Ignore column</SelectItem>
                  </Select>
                </div>
              );
            })}
          </div>
        ) : null}

        {preview.projectedBalances.length > 0 ? (
          <div className="space-y-1.5">
            <div className="text-xs font-bold">Projected net balance changes by currency</div>
            <div className="flex flex-wrap gap-2">
              {preview.projectedBalances
                .filter((b) => b.netMinor !== 0)
                .map((b) => (
                  <span
                    key={`${b.currency}-${b.personId}`}
                    className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1 text-xs"
                  >
                    {b.displayName}:{" "}
                    <strong>
                      {b.netMinor > 0 ? "+" : "-"}
                      {formatMinorUnits(Math.abs(b.netMinor), b.currency)}
                    </strong>
                  </span>
                ))}
            </div>
          </div>
        ) : null}

        {preview.rows.length > 0 ? (
          <fieldset className="flex flex-wrap gap-x-4">
            <legend className="text-xs font-bold">Show rows</legend>
            {(["held", "invalid", "skipped", "ready"] as const).map((status) => (
              <label key={status} className="flex min-h-11 items-center gap-2 text-xs capitalize cursor-pointer">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--bm-accent)]"
                  checked={visible[status]}
                  onChange={() => setVisible((prev) => ({ ...prev, [status]: !prev[status] }))}
                />
                {status} ({preview.counts[status]})
              </label>
            ))}
          </fieldset>
        ) : null}
        {rows.length > 0 ? (
          <ul className="max-h-60 divide-y divide-[var(--bm-border)] overflow-y-auto rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)]">
            {rows.map((row) => (
              <li key={row.rowId} className="px-3.5 py-2.5 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    #{row.rowNumber} · {row.description}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {row.amountMinor !== null && row.currency ? (
                      <span className="font-bold">{formatMinorUnits(row.amountMinor, row.currency)}</span>
                    ) : null}
                    <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold">
                      {row.kind === "imported_net" && row.status === "ready"
                        ? "imported net"
                        : row.status === "ready"
                          ? row.kind
                          : row.status}
                    </span>
                    {row.duplicateCandidate ? (
                      <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-negative)]">
                        duplicate
                      </span>
                    ) : null}
                  </div>
                </div>
                {row.issues.map((issue, idx) => (
                  <div key={`${row.rowId}_iss_${idx}`} className="text-[11px] text-[var(--bm-text-muted)]">
                    {issue.message}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="text-xs text-[var(--bm-text-muted)]">
            {preview.counts.ready === preview.rows.length && preview.rows.length > 0
              ? "All rows are ready. Select Ready to review them."
              : "No rows match the selected filters."}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy || group.archived || !isActiveMember || preview.counts.ready === 0}
            aria-busy={busy || undefined}
            onClick={() => void handleCommitImport()}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            {busy ? <Spinner size={13} /> : null}
            <span>{busy ? "Importing…" : `Import ${preview.counts.ready} ready row(s)`}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
