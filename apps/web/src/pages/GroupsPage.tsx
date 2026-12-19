import { ArrowLeft, ChevronRight, Plus, Users } from "lucide-react";
import { Link, useParams } from "react-router";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { ExpenseDetailModal } from "../components/ExpenseDetailModal";
import { GroupMigrationModal } from "../components/GroupMigrationModal";
import { LedgerFilterSheet } from "../components/LedgerFilterSheet";
import { SettleModal } from "../components/SettleModal";
import { SettlementDetailModal } from "../components/SettlementDetailModal";
import { UserAvatar } from "../common/UserAvatar";
import { CreateGroup } from "./CreateGroup";
import { GuestInvitation } from "./GuestInvitation";
import { SelectedGroup } from "./SelectedGroup";
import { useGroupsPageModel } from "./useGroupsPageModel";

export function GroupsPage(props: Parameters<typeof useGroupsPageModel>[0]) {
  const { groupId } = useParams();
  return <GroupRoute key={groupId ?? "directory"} {...props} />;
}
function GroupRoute(props: Parameters<typeof useGroupsPageModel>[0]) {
  const model = useGroupsPageModel(props);
  const {
    groupId,
    account,
    groups,
    groupsLoading,
    openAddExpense,
    createOpen,
    selectedGroup,
    isActiveMember,
    members,
    ledgerFilters,
    setLedgerFilters,
    filterSheetOpen,
    setFilterSheetOpen,
    resumableImportJob,
    migrationOpen,
    setMigrationOpen,
    settingsOpen,
    settingsTab,
    setSettingsTab,
    inviteGuestTarget,
    settleOpen,
    setSettleOpen,
    inspectedExpense,
    setInspectedExpense,
    inspectedSettlement,
    setInspectedSettlement,
    confirmState,
    setConfirmState,
    confirmBusy,
    confirmError,
    handleExecuteConfirm,
    isMePerson,
    shortName,
    categories,
    deletedCount,
  } = model;
  return (
    <div className="space-y-6">
      {!groupId && !createOpen && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Groups</h1>
            </div>
            <Link to="?create=1" className="bm-primary">
              <Plus size={17} />
              New group
            </Link>
          </div>
          {groupsLoading ? (
            <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-sm text-[var(--bm-text-muted)]">
              Loading groups…
            </div>
          ) : groups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface)] p-8 text-center">
              <Users size={28} className="mx-auto text-[var(--bm-text-muted)]" aria-hidden="true" />
              <h2 className="mt-3 text-base font-bold">Create your first group</h2>
              <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
                Use New group to start splitting expenses with friends or guests.
              </p>
            </div>
          ) : (
            <nav aria-label="Group list" className="bm-directory">
              {groups.map((group) => (
                <Link key={group.groupId} to={"/app/groups/" + group.groupId}>
                  <UserAvatar displayName={group.name} avatarUrl={group.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate">{group.name}</strong>
                    <span className="text-xs text-[var(--bm-text-muted)]">
                      {group.memberCount} {group.memberCount === 1 ? "member" : "members"} ·{" "}
                      {group.defaultCurrency}
                    </span>
                  </span>
                  {group.archived && <span className="text-xs">Archived</span>}
                  <ChevronRight size={18} />
                </Link>
              ))}
            </nav>
          )}
        </>
      )}
      {groupId &&
        (settingsOpen && settingsTab === "members" ? (
          <button type="button" className="bm-back cursor-pointer" onClick={() => setSettingsTab("settings")}>
            <ArrowLeft size={16} />
            Back to group settings
          </button>
        ) : (
          <Link className="bm-back" to={settingsOpen ? "/app/groups/" + groupId : "/app/groups"}>
            <ArrowLeft size={16} />
            {settingsOpen ? "Back to group" : "All groups"}
          </Link>
        ))}
      {groupId && !selectedGroup && (
        <p role="status">{groupsLoading ? "Loading group…" : "Group unavailable"}</p>
      )}
      {selectedGroup ? <SelectedGroup model={model} /> : null}

      {createOpen && <CreateGroup model={model} />}
      {/* Guest claim invitation modal */}
      {inviteGuestTarget ? <GuestInvitation model={model} /> : null}

      {selectedGroup ? (
        <SettleModal
          open={settleOpen}
          scopeType="group"
          groupId={selectedGroup.groupId}
          scopeTitle={selectedGroup.name}
          accountUid={account.uid}
          claimedGuestIds={account.claimedGuestIds}
          people={members.map((m) => ({
            personId: m.personId,
            uid: m.uid,
            displayName: m.displayName,
          }))}
          defaultCurrency={selectedGroup.defaultCurrency}
          onClose={() => setSettleOpen(false)}
          onSettled={() => undefined}
        />
      ) : null}

      <ExpenseDetailModal
        members={members}
        expense={inspectedExpense}
        accountUid={account.uid}
        claimedGuestIds={account.claimedGuestIds}
        isActiveGroupMember={isActiveMember}
        groupArchived={Boolean(selectedGroup?.archived)}
        onClose={() => setInspectedExpense(null)}
        onEdit={(exp) => {
          openAddExpense({
            groupId: exp.groupId,
            editingExpense: exp,
            onCancel: () => setInspectedExpense(exp),
          });
        }}
        onDeleted={() => undefined}
      />

      <SettlementDetailModal
        settlement={inspectedSettlement}
        canEdit={Boolean(
          isActiveMember &&
          !selectedGroup?.archived &&
          inspectedSettlement &&
          (isMePerson(inspectedSettlement.fromPersonId, null) ||
            isMePerson(inspectedSettlement.toPersonId, null)),
        )}
        fromLabel={
          inspectedSettlement
            ? isMePerson(inspectedSettlement.fromPersonId, null)
              ? "You"
              : shortName(inspectedSettlement.fromName)
            : ""
        }
        toLabel={
          inspectedSettlement
            ? isMePerson(inspectedSettlement.toPersonId, null)
              ? "you"
              : shortName(inspectedSettlement.toName)
            : ""
        }
        onClose={() => setInspectedSettlement(null)}
        onUpdated={() => undefined}
      />

      {selectedGroup && migrationOpen ? (
        <GroupMigrationModal
          key={selectedGroup.groupId}
          open={migrationOpen}
          group={selectedGroup}
          members={members}
          isActiveMember={isActiveMember}
          initialResumeJob={resumableImportJob}
          onClose={() => setMigrationOpen(false)}
          onImported={() => undefined}
        />
      ) : null}

      <ConfirmDialog
        open={confirmState !== null}
        title={
          confirmState?.kind === "archive"
            ? `Archive ${selectedGroup?.name}?`
            : confirmState?.kind === "leave"
              ? `Leave ${selectedGroup?.name}?`
              : `Remove ${confirmState?.member.displayName} from ${selectedGroup?.name}?`
        }
        description={
          confirmState?.kind === "archive"
            ? "Archiving makes this group read-only. History and balances stay visible, while expenses, edits, repayments and membership changes are blocked until unarchived."
            : confirmState?.kind === "leave"
              ? "Your existing balances remain preserved. After leaving, you can still view history up to departure and repayments involving you."
              : "Their existing balances stay preserved and they will no longer see future group expenses or edits."
        }
        confirmLabel={
          confirmState?.kind === "archive"
            ? "Archive group"
            : confirmState?.kind === "leave"
              ? "Leave group"
              : "Remove member"
        }
        busy={confirmBusy}
        error={confirmError}
        onConfirm={() => void handleExecuteConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      <LedgerFilterSheet
        open={filterSheetOpen}
        categories={categories}
        filters={ledgerFilters}
        deletedCount={deletedCount}
        onApply={setLedgerFilters}
        onClose={() => setFilterSheetOpen(false)}
      />
    </div>
  );
}
