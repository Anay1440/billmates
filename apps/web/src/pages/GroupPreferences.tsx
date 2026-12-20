import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@billmates/core";
import { ChevronRight, FileSpreadsheet, Repeat, Users } from "lucide-react";
import { Link } from "react-router";
import { Spinner } from "../common/ActionButton";
import { PictureEditor } from "../components/PictureEditor";
import { Select, SelectItem } from "../common/Controls";
import { Switch } from "../common/Switch";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function GroupPreferences({ model }: { model: GroupsPageModel }) {
  const {
    selectedGroup,
    isPersonalGroup,
    members,
    membersLoading,
    groupSchedules,
    editName,
    setEditName,
    editCurrency,
    setEditCurrency,
    editSimplifyDebts,
    setEditSimplifyDebts,
    manageBusy,
    manageAction,
    handleSaveGroupSettings,
  } = model;
  if (!selectedGroup) return null;
  if (isPersonalGroup) {
    const recurringCount = groupSchedules.filter((s) => s.status !== "ended").length;
    return (
      <div className="space-y-5">
        <section className="space-y-4 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-bold">Personal group settings</h2>
            <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
              Your Personal group is always available for solo expenses. It cannot be renamed, deleted, or
              have other people added, but you can customize its icon.
            </p>
          </div>
          <PictureEditor
            key={selectedGroup.groupId}
            name={selectedGroup.name}
            groupId={selectedGroup.groupId}
            avatarUrl={selectedGroup.avatarUrl}
            className=""
          />
        </section>

        <div className="space-y-2">
          <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--bm-text-muted)]">
            Manage
          </h3>
          <div className="bm-directory overflow-hidden">
            <Link to={"/app/groups/" + selectedGroup.groupId + "/settings/recurring"}>
              <span className="bm-icon shrink-0">
                <Repeat size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-sm">Recurring expenses ({recurringCount})</strong>
                <span className="block truncate text-xs text-[var(--bm-text-muted)]">
                  View, edit, pause, or delete recurring personal expenses
                </span>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    );
  }
  const activeMemberCount = members.filter((m) => m.status === "active").length;
  const recurringCount = groupSchedules.filter((s) => s.status !== "ended").length;
  const trimmedName = editName.trim();
  const isDirty =
    trimmedName !== selectedGroup.name ||
    editCurrency !== selectedGroup.defaultCurrency ||
    editSimplifyDebts !== selectedGroup.simplifyDebts;
  return (
    <div className="space-y-5">
      <h2 className="px-1 text-lg font-bold">Group settings</h2>

      {!selectedGroup.archived ? (
        <section
          aria-labelledby="group-settings-general-heading"
          className="space-y-5 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="group-settings-general-heading" className="text-sm font-semibold">
              General
            </h3>
            <span className="text-xs text-[var(--bm-text-muted)]">
              Picture saves automatically
            </span>
          </div>

          <PictureEditor
            key={selectedGroup.groupId}
            name={selectedGroup.name}
            groupId={selectedGroup.groupId}
            avatarUrl={selectedGroup.avatarUrl}
            className=""
          />

          <form onSubmit={handleSaveGroupSettings} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px] sm:items-start">
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-group-name"
                  className="block text-xs font-semibold text-[var(--bm-text-muted)]"
                >
                  Group name
                </label>
                <input
                  autoComplete="off"
                  id="edit-group-name"
                  type="search"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="block h-[42px] w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-group-currency"
                  className="block text-xs font-semibold text-[var(--bm-text-muted)]"
                >
                  Currency
                </label>
                <Select
                  id="edit-group-currency"
                  aria-label="Edit group currency"
                  value={editCurrency}
                  onValueChange={(next) => setEditCurrency(next as CurrencyCode)}
                  className="h-[42px] w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 text-sm"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </SelectItem>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-[var(--bm-border)] pt-4">
              <div className="min-w-0">
                <label
                  htmlFor="group-simplify-debts"
                  className="block cursor-pointer text-sm font-medium"
                >
                  Simplify debts
                </label>
                <p className="text-xs text-[var(--bm-text-muted)]">
                  Combine balances to reduce the number of repayments
                </p>
              </div>
              <Switch
                id="group-simplify-debts"
                checked={editSimplifyDebts}
                disabled={manageBusy}
                onCheckedChange={setEditSimplifyDebts}
              />
            </div>

            <div className="flex flex-col-reverse gap-2.5 border-t border-[var(--bm-border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs text-[var(--bm-text-muted)]">
                {isDirty ? "You have unsaved changes" : ""}
              </span>
              <button
                type="submit"
                disabled={manageBusy || !isDirty || !trimmedName}
                aria-busy={manageAction === "save" || undefined}
                className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 text-sm font-semibold cursor-pointer disabled:cursor-default disabled:opacity-50 sm:w-auto"
                style={{
                  backgroundColor: "var(--bm-accent)",
                  color: "var(--bm-on-accent)",
                }}
              >
                {manageAction === "save" ? <Spinner size={14} /> : null}
                <span>{manageAction === "save" ? "Saving…" : "Save"}</span>
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <div className="space-y-2">
        <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--bm-text-muted)]">
          Manage
        </h3>
        <div className="bm-directory overflow-hidden">
          <Link to={"/app/groups/" + selectedGroup.groupId + "/settings/members"}>
            <span className="bm-icon shrink-0">
              <Users size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block text-sm">Members ({activeMemberCount})</strong>
              <span className="block truncate text-xs text-[var(--bm-text-muted)]">
                {membersLoading
                  ? "Loading members…"
                  : selectedGroup.archived
                    ? "View group members"
                    : "View, add, or remove members"}
              </span>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
          <Link to={"/app/groups/" + selectedGroup.groupId + "/settings/recurring"}>
            <span className="bm-icon shrink-0">
              <Repeat size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block text-sm">Recurring expenses ({recurringCount})</strong>
              <span className="block truncate text-xs text-[var(--bm-text-muted)]">
                {selectedGroup.archived
                  ? "View recurring group expenses"
                  : "View, edit, pause, or delete recurring expenses"}
              </span>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
          <Link to={"/app/groups/" + selectedGroup.groupId + "/settings/import-export"}>
            <span className="bm-icon shrink-0">
              <FileSpreadsheet size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block text-sm">Import / Export</strong>
              <span className="block truncate text-xs text-[var(--bm-text-muted)]">
                {selectedGroup.archived
                  ? "Export group history"
                  : "Import from Splitwise CSV or export group data"}
              </span>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
