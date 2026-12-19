import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@billmates/core";
import { ChevronRight, Users } from "lucide-react";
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
    setSettingsTab,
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
    return (
      <div className="space-y-4 border-t border-[var(--bm-border)] pt-5">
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
        />
      </div>
    );
  }
  return (
    <div className="space-y-4 border-t border-[var(--bm-border)] pt-5">
      <div>
        <h2 className="text-lg font-bold">Group settings</h2>
      </div>

      {!selectedGroup.archived ? (
        <>
          <PictureEditor
            key={selectedGroup.groupId}
            name={selectedGroup.name}
            groupId={selectedGroup.groupId}
            avatarUrl={selectedGroup.avatarUrl}
          />
          <form
            onSubmit={handleSaveGroupSettings}
            className="grid gap-3 sm:grid-cols-[1fr_130px_auto] sm:items-end"
          >
            <div className="space-y-1">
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
                className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-xs"
              />
            </div>
            <div className="space-y-1">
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
                className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-2 text-xs"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code}
                  </SelectItem>
                ))}
              </Select>
            </div>
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="group-simplify-debts"
                className="text-sm font-medium cursor-pointer"
              >
                Simplify debts
              </label>
              <div className="flex items-center gap-2">
                <Switch
                  id="group-simplify-debts"
                  checked={editSimplifyDebts}
                  disabled={manageBusy}
                  onCheckedChange={setEditSimplifyDebts}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={manageBusy}
              aria-busy={manageAction === "save" || undefined}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              {manageAction === "save" ? <Spinner size={12} /> : null}
              <span>{manageAction === "save" ? "Saving…" : "Save"}</span>
            </button>
          </form>
        </>
      ) : null}

      <div className="bm-directory">
        <button
          type="button"
          onClick={() => setSettingsTab("members")}
          className="flex w-full items-center gap-3 p-3 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
        >
          <Users size={18} className="text-[var(--bm-accent)]" />
          <span className="min-w-0 flex-1">
            <strong className="block text-sm">
              Members ({members.filter((m) => m.status === "active").length})
            </strong>
            <span className="block truncate text-xs text-[var(--bm-text-muted)]">
              {membersLoading
                ? "Loading members…"
                : selectedGroup.archived
                  ? "View group members"
                  : "View, add, or remove members"}
            </span>
          </span>
          <ChevronRight size={18} className="text-[var(--bm-text-muted)]" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
