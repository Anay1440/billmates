import { Archive, ArchiveRestore, Banknote, FileSpreadsheet, LogOut, Plus, Settings2 } from "lucide-react";
import { IconButton } from "../common/ActionButton";
import { formatGroupSubtitle } from "../common/personalGroup";
import { UserAvatar } from "../common/UserAvatar";
import { GroupBalances } from "./GroupBalances";
import { GroupMembers } from "./GroupMembers";
import { GroupPreferences } from "./GroupPreferences";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function GroupHeader({ model }: { model: GroupsPageModel }) {
  const {
    navigate,
    groupId,
    openAddExpense,
    selectedGroup,
    isPersonalGroup,
    isActiveMember,
    members,
    resumableImportJob,
    setMigrationOpen,
    settingsOpen,
    settingsTab,
    manageError,
    manageBusy,
    manageAction,
    setSettleOpen,
    setConfirmState,
    setConfirmError,
    handleUnarchive,
  } = model;
  if (!selectedGroup) return null;
  return (
    <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {!settingsOpen && (
              <UserAvatar displayName={selectedGroup.name} avatarUrl={selectedGroup.avatarUrl} size="lg" />
            )}
            <h1 className="text-2xl font-bold tracking-tight wrap-anywhere">{selectedGroup.name}</h1>
            {selectedGroup.archived ? (
              <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2.5 py-0.5 text-xs font-semibold text-[var(--bm-text-muted)]">
                Archived (read-only)
              </span>
            ) : null}
            {!isActiveMember ? (
              <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2.5 py-0.5 text-xs font-semibold text-[var(--bm-text-muted)]">
                Former member
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
            {formatGroupSubtitle(selectedGroup, true)}
          </p>
        </div>

        {!settingsOpen && (
          <div className="flex flex-wrap items-center gap-2">
            {!selectedGroup.archived && isActiveMember ? (
              <IconButton
                label="Add expense"
                icon={Plus}
                size={16}
                variant="primary"
                onClick={(event) =>
                  openAddExpense(
                    isPersonalGroup
                      ? { scopeType: "personal", trigger: event.currentTarget }
                      : selectedGroup.groupId,
                    event.currentTarget,
                  )
                }
              />
            ) : null}

            {!isPersonalGroup && !selectedGroup.archived && members.length >= 2 ? (
              <IconButton
                label="Record repayment"
                icon={Banknote}
                size={16}
                onClick={() => setSettleOpen(true)}
              />
            ) : null}

            {isActiveMember ? (
              <IconButton
                label="Settings"
                icon={Settings2}
                size={16}
                onClick={() => navigate("/app/groups/" + groupId + "/settings")}
              />
            ) : null}

            {!isPersonalGroup ? (
              <IconButton
                label="Import / Export"
                icon={FileSpreadsheet}
                size={16}
                onClick={() => setMigrationOpen(true)}
              />
            ) : null}
          </div>
        )}
      </div>

      {!settingsOpen && resumableImportJob && !selectedGroup.archived && isActiveMember ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] px-4 py-3 text-xs">
          <span>
            An interrupted import ({resumableImportJob.importedCount} imported,{" "}
            {Math.max(0, resumableImportJob.nextIndex)} processed) is ready to resume.
          </span>
          <button
            type="button"
            onClick={() => setMigrationOpen(true)}
            className="rounded-xl px-3 py-1.5 font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            Resume import
          </button>
        </div>
      ) : null}

      {selectedGroup.archived && isActiveMember ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-4 py-3 text-xs">
          <span className="text-[var(--bm-text-muted)]">
            This group is archived. Expenses, edits, repayments and membership changes are paused.
          </span>
          <IconButton
            label="Unarchive group"
            icon={ArchiveRestore}
            size={16}
            variant="primary"
            disabled={manageBusy}
            loading={manageAction === "unarchive"}
            onClick={() => void handleUnarchive()}
          />
        </div>
      ) : null}

      {manageError ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-negative)]"
        >
          {manageError}
        </div>
      ) : null}

      {settingsOpen && settingsTab === "settings" ? <GroupPreferences model={model} /> : null}

      {((settingsOpen && settingsTab === "members" && !isPersonalGroup) || !isActiveMember) && (
        <GroupMembers model={model} />
      )}
      {settingsOpen && settingsTab === "settings" && !selectedGroup.archived && !isPersonalGroup && (
        <div className="flex flex-wrap gap-3 border-t border-[var(--bm-border)] pt-5">
          <button
            type="button"
            onClick={() => {
              setConfirmError(null);
              setConfirmState({ kind: "archive" });
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bm-surface-elevated)] cursor-pointer"
          >
            <Archive size={12} />
            <span>Archive group</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmError(null);
              setConfirmState({ kind: "leave" });
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--bm-negative)] px-3 py-1.5 text-xs font-semibold text-[var(--bm-negative)] cursor-pointer"
          >
            <LogOut size={12} />
            <span>Leave group</span>
          </button>
        </div>
      )}
      {!settingsOpen && !isPersonalGroup && <GroupBalances model={model} />}
    </div>
  );
}
