import { useState } from "react";
import { ArrowLeft, ChevronRight, Plus } from "lucide-react";
import { Link, useParams } from "react-router";
import { ConfirmDialog } from "../common/ConfirmDialog";
import {
  GROUP_FILTER_OPTIONS,
  filterGroupsByStatus,
  getGroupEmptyMessage,
  isActiveGroupMember,
  type GroupFilter,
} from "../common/groupFilters";
import { buildGroupSuggestedSettlements } from "../common/settlementSuggestions";
import { useGroupBalanceLabel } from "../common/useGroupBalanceLabel";
import { ExpenseDetailModal } from "../components/ExpenseDetailModal";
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
  const [groupFilter, setGroupFilter] = useState<GroupFilter>("active");
  const {
    groupId,
    account,
    displayGroups,
    groupsLoading,
    openAddExpense,
    createOpen,
    selectedGroup,
    isPersonalGroup,
    isActiveMember,
    members,
    ledgerFilters,
    setLedgerFilters,
    filterSheetOpen,
    setFilterSheetOpen,
    settingsOpen,
    settingsSection,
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
    groupBalances,
    pairBalances,
  } = model;
  const directoryOpen = !groupId && !createOpen;
  const filteredGroups = directoryOpen ? filterGroupsByStatus(displayGroups, account.uid, groupFilter) : [];
  const groupBalanceLabel = useGroupBalanceLabel(filteredGroups);
  const groupSuggestions =
    selectedGroup && !isPersonalGroup && isActiveMember && !selectedGroup.archived
      ? buildGroupSuggestedSettlements({
          groupBalances,
          pairBalances,
          simplifyDebts: selectedGroup.simplifyDebts,
          isActiveMember,
          defaultCurrency: selectedGroup.defaultCurrency,
          isMePerson: (personId) =>
            isMePerson(
              personId,
              members.find((m) => m.personId === personId)?.uid ?? null,
            ),
        })
      : [];
  return (
    <div className="space-y-6">
      {directoryOpen && (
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
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter groups">
            {GROUP_FILTER_OPTIONS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={groupFilter === tab.id}
                onClick={() => setGroupFilter(tab.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  groupFilter === tab.id
                    ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                    : "border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-text-muted)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {groupsLoading ? (
            <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-sm text-[var(--bm-text-muted)]">
              Loading groups…
            </div>
          ) : filteredGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-center text-sm text-[var(--bm-text-muted)]">
              {getGroupEmptyMessage(groupFilter)}
            </div>
          ) : (
            <nav aria-label="Group list" className="bm-directory">
              {filteredGroups.map((group) => {
                const isFormerMember = !isActiveGroupMember(group, account.uid);
                return (
                  <Link key={group.groupId} to={"/app/groups/" + group.groupId}>
                    <UserAvatar displayName={group.name} avatarUrl={group.avatarUrl} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <strong className="truncate">{group.name}</strong>
                        {isFormerMember ? (
                          <span className="shrink-0 rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                            Former member
                          </span>
                        ) : null}
                      </span>
                      <span className="wrap-anywhere text-xs text-[var(--bm-text-muted)]">
                        {groupBalanceLabel(group)}
                      </span>
                    </span>
                    {group.archived && <span className="text-xs">Archived</span>}
                    <ChevronRight size={18} />
                  </Link>
                );
              })}
            </nav>
          )}
        </>
      )}
      {groupId &&
        (settingsOpen && settingsSection !== "settings" ? (
          <Link className="bm-back" to={"/app/groups/" + groupId + "/settings"}>
            <ArrowLeft size={16} />
            Back to group settings
          </Link>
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

      {selectedGroup && !isPersonalGroup && isActiveMember && !selectedGroup.archived ? (
        <SettleModal
          open={settleOpen}
          scopeType="group"
          groupId={selectedGroup.groupId}
          scopeTitle={selectedGroup.name}
          accountUid={account.uid}
          claimedGuestIds={account.claimedGuestIds}
          people={members}
          defaultCurrency={selectedGroup.defaultCurrency}
          suggestions={groupSuggestions}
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
            onExpenseSaved: model.replaceEntry,
            onCancel: () => setInspectedExpense(exp),
          });
        }}
        onDeleted={result => model.replaceEntry(result.expense)}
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
        onUpdated={(_, row) => model.replaceEntry(row)}
      />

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
