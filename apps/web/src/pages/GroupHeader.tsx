import { Archive, ArchiveRestore, LogOut, Plus, Settings2, Trash2 } from "lucide-react";
import { ActionIcon, IconButton } from "../common/ActionButton";
import { canDeleteGroup } from "../common/groupFilters";
import { formatGroupSubtitle } from "../common/personalGroup";
import { UserAvatar } from "../common/UserAvatar";
import { RecurringSchedulesCard } from "../components/RecurringSchedulesCard";
import { GroupBalances } from "./GroupBalances";
import { GroupImportExport } from "./GroupImportExport";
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
    groupSchedules,
    resumableImportJob,
    settingsOpen,
    settingsSection,
    manageError,
    manageBusy,
    manageAction,
    setConfirmState,
    setConfirmError,
    handleUnarchive,
  } = model;
  if (!selectedGroup) return null;
  const canDelete = canDeleteGroup(selectedGroup, model.account.uid);
  const DangerIcon = canDelete ? Trash2 : LogOut;
  const isSettingsView = settingsOpen && settingsSection === "settings";
  return (
    <div
      className={
        isSettingsView
          ? "space-y-5"
          : "rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6 space-y-5"
      }
    >
      <div
        className={
          isSettingsView
            ? "flex flex-nowrap items-center justify-between gap-3 px-1"
            : "flex flex-nowrap items-center justify-between gap-3"
        }
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {!settingsOpen && (
            <UserAvatar
              displayName={selectedGroup.name}
              avatarUrl={selectedGroup.avatarUrl}
              size="lg"
            />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-bold tracking-tight">{selectedGroup.name}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-xs text-[var(--bm-text-muted)]">
                {formatGroupSubtitle(selectedGroup, true)}
              </p>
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
          </div>
        </div>

        {!settingsOpen && (
          <div className="flex shrink-0 items-center gap-2">
            {!selectedGroup.archived && isActiveMember ? (
              <IconButton
                label="Add expense"
                showLabelOnDesktop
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

            {isActiveMember ? (
              <IconButton
                label="Settings"
                showLabelOnDesktop
                icon={Settings2}
                size={16}
                onClick={() => navigate("/app/groups/" + groupId + "/settings")}
              />
            ) : !isPersonalGroup ? (
              <IconButton
                label="Remove from list"
                showLabelOnDesktop
                icon={Trash2}
                size={16}
                onClick={() => {
                  setConfirmError(null);
                  setConfirmState({ kind: "dismiss", groupId: selectedGroup.groupId });
                }}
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
            onClick={() => navigate("/app/groups/" + groupId + "/settings/import-export")}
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
          <button
            type="button"
            disabled={manageBusy || manageAction === "unarchive"}
            aria-busy={manageAction === "unarchive" || undefined}
            onClick={() => void handleUnarchive()}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--bm-accent)] px-3 text-xs font-semibold text-[var(--bm-on-accent)] transition-colors hover:bg-[var(--bm-accent-hover)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <ActionIcon icon={ArchiveRestore} loading={manageAction === "unarchive"} size={16} />
            <span className="whitespace-nowrap">Unarchive group</span>
          </button>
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

      {settingsOpen && settingsSection === "settings" ? <GroupPreferences model={model} /> : null}

      {((settingsOpen && settingsSection === "members" && !isPersonalGroup) || !isActiveMember) && (
        <GroupMembers model={model} />
      )}
      {settingsOpen && settingsSection === "recurring" ? (
        <RecurringSchedulesCard
          schedules={groupSchedules}
          canManage={isActiveMember}
          groupArchived={selectedGroup.archived}
          onEdit={(sched, onCancel) =>
            openAddExpense({
              groupId: isPersonalGroup ? null : selectedGroup.groupId,
              scopeType: isPersonalGroup ? "personal" : "group",
              editingSchedule: sched,
              onCancel,
            })
          }
        />
      ) : null}
      {settingsOpen && settingsSection === "import-export" && !isPersonalGroup ? (
        <GroupImportExport
          key={selectedGroup.groupId}
          group={selectedGroup}
          members={members}
          isActiveMember={isActiveMember}
          initialResumeJob={resumableImportJob}
        />
      ) : null}
      {isSettingsView && isActiveMember && !selectedGroup.archived && !isPersonalGroup && (
        <div className="space-y-2">
          <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--bm-text-muted)]">
            Danger zone
          </h3>
          <section className="divide-y divide-[var(--bm-border)] overflow-hidden rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-sm font-medium">Archive this group</p>
                <p className="text-xs text-[var(--bm-text-muted)]">
                  Pause new expenses, edits, repayments, and membership changes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmError(null);
                  setConfirmState({ kind: "archive" });
                }}
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 text-xs font-semibold hover:bg-[var(--bm-surface-elevated)] cursor-pointer"
              >
                <Archive size={14} aria-hidden="true" />
                <span>Archive group</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--bm-negative)]">
                  {canDelete ? "Delete this group" : "Leave this group"}
                </p>
                <p className="text-xs text-[var(--bm-text-muted)]">
                  {canDelete
                    ? "You’re the only member. Deleting this group is permanent."
                    : "Remove yourself from future splits and group updates."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmError(null);
                  setConfirmState(
                    canDelete
                      ? { kind: "delete", groupId: selectedGroup.groupId }
                      : { kind: "leave" },
                  );
                }}
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--bm-negative)] px-4 text-xs font-semibold text-[var(--bm-negative)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
              >
                <DangerIcon size={14} aria-hidden="true" />
                <span>{canDelete ? "Delete group" : "Leave group"}</span>
              </button>
            </div>
          </section>
        </div>
      )}
      {!settingsOpen && !isPersonalGroup && <GroupBalances model={model} />}
    </div>
  );
}
