import { Users } from "lucide-react";
import { Select, SelectItem } from "../common/Controls";
import { Switch } from "../common/Switch";
import { Spinner } from "../common/ActionButton";
import type { GroupMigrationModalModel } from "./useGroupMigrationModalModel";

export function ImportSetup({ model }: { model: GroupMigrationModalModel }) {
  const {
    participants,
    participantMappings,
    activeMembers,
    handleMappingChange,
    busy,
    preview,
    assumeSinglePayer,
    setAssumeSinglePayer,
    reviewRows,
  } = model;
  return (
    <>
      {preview?.format === "splitwise_csv" && (
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-[var(--bm-surface-subtle)] p-4">
          <div>
            <label htmlFor="single-payer" className="cursor-pointer text-sm font-semibold">
              Assume one payer
            </label>
            <p className="mt-1 text-xs leading-relaxed text-[var(--bm-text-muted)]">
              If only one person has a positive balance, treat them as the payer. Turn off to keep uncertain
              payers and shares unknown.
            </p>
          </div>
          <Switch
            id="single-payer"
            checked={assumeSinglePayer}
            disabled={busy}
            onCheckedChange={setAssumeSinglePayer}
          />
        </div>
      )}
      {participants.length > 0 && (
        <section>
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Users size={16} aria-hidden="true" /> Match people
            <span className="ml-auto text-xs font-medium text-[var(--bm-text-muted)]">
              {participants.filter((p) => participantMappings[p.rawName]).length} of {participants.length}
            </span>
          </h3>
          <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
            Choose a group member, create a guest or ignore each column. Rows with unmatched people may be
            held.
          </p>
          <div className="mt-2 max-h-[42dvh] divide-y divide-[var(--bm-border)] overflow-y-auto px-1">
            {participants.map((up) => {
              const current = participantMappings[up.rawName];
              const selectedVal = !current
                ? "unset"
                : current.kind === "existing"
                  ? `existing:${current.personId}`
                  : current.kind === "guest"
                    ? `guest:${current.displayName}`
                    : "ignore";
              return (
                <div key={up.rawName} className="grid gap-2 py-3 sm:grid-cols-2 sm:items-center text-sm">
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="font-semibold">{up.rawName}</span>
                    {!current && up.matchingPersonIds.length > 1 && (
                      <p className="text-xs text-[var(--bm-text-muted)]">Multiple matches</p>
                    )}
                  </div>
                  <Select
                    disabled={busy}
                    aria-label={`Map participant ${up.rawName}`}
                    value={selectedVal}
                    onValueChange={(val) => {
                      if (val === "unset") {
                        handleMappingChange(up.rawName, null);
                      } else if (val === "ignore") {
                        handleMappingChange(up.rawName, {
                          kind: "ignore",
                        });
                      } else if (val.startsWith("guest:")) {
                        handleMappingChange(up.rawName, {
                          kind: "guest",
                          displayName: val.slice(6),
                        });
                      } else if (val.startsWith("existing:")) {
                        handleMappingChange(up.rawName, {
                          kind: "existing",
                          personId: val.slice(9),
                        });
                      }
                    }}
                    className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-1.5 text-xs"
                  >
                    <SelectItem value="unset">Choose a person…</SelectItem>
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
        </section>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void reviewRows()}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--bm-accent)] px-5 text-sm font-semibold text-[var(--bm-on-accent)] disabled:opacity-60 sm:w-auto"
        >
          {busy && <Spinner size={14} />} Review rows
        </button>
      </div>
    </>
  );
}
