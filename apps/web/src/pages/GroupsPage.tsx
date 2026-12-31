import { useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { Link, useParams } from "react-router";
import { ConfirmDialog } from "../common/ConfirmDialog";
import {
  buildGroupDirectorySections,
  filterGroupsByQuery,
  filterGroupsByStatus,
  type GroupFilter,
} from "../common/groupFilters";
import { buildGroupSuggestedSettlements } from "../common/settlementSuggestions";
import { useGroupBalanceLabel } from "../common/useGroupBalanceLabel";
import { ExpenseDetailModal } from "../components/ExpenseDetailModal";
import { LedgerFilterSheet } from "../components/LedgerFilterSheet";
import { SettleModal } from "../components/SettleModal";
import { SettlementDetailModal } from "../components/SettlementDetailModal";
import { CreateGroup } from "./CreateGroup";
import { GroupDirectory } from "./GroupDirectory";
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
  const [groupSearch, setGroupSearch] = useState("");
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
  const statusGroups = directoryOpen
    ? filterGroupsByStatus(displayGroups, account.uid, groupFilter)
    : [];
  // Balances stay subscribed for the whole status tab, so searching does not
  // start new Firestore listeners for each keystroke.
  const { balanceLabel, directoryAmounts } = useGroupBalanceLabel(statusGroups);
  const filteredGroups = directoryOpen ? filterGroupsByQuery(statusGroups, groupSearch) : [];
  const directorySections = directoryOpen
    ? buildGroupDirectorySections(filteredGroups, directoryAmounts)
    : null;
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
          <GroupDirectory
            groups={filteredGroups}
            sections={directorySections}
            loading={groupsLoading}
            accountUid={account.uid}
            groupFilter={groupFilter}
            onFilterChange={setGroupFilter}
            search={groupSearch}
            onSearchChange={setGroupSearch}
            balanceLabel={balanceLabel}
          />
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
        onDeleted={(result) => model.replaceEntry(result.expense)}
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
        open={
          confirmState !== null &&
          ((confirmState.kind !== "delete" && confirmState.kind !== "dismiss") ||
            confirmState.groupId === selectedGroup?.groupId)
        }
        title={
          confirmState?.kind === "delete"
            ? `Delete ${selectedGroup?.name}?`
            : confirmState?.kind === "dismiss"
              ? `Remove ${selectedGroup?.name} from your list?`
              : confirmState?.kind === "archive"
                ? `Archive ${selectedGroup?.name}?`
                : confirmState?.kind === "leave"
                  ? `Leave ${selectedGroup?.name}?`
                  : `Remove ${confirmState?.member.displayName} from ${selectedGroup?.name}?`
        }
        description={
          confirmState?.kind === "delete"
            ? "This permanently removes the group from your list and deletes its recurring schedules. Former members keep access until they remove the group. Once nobody remains, all group records and pictures are permanently deleted. You can’t undo this."
            : confirmState?.kind === "dismiss"
              ? "You will no longer see this group or its history in your Former groups list. If everyone removes the group, its records and picture are permanently deleted."
              : confirmState?.kind === "archive"
                ? "Archiving makes this group read-only. History and balances stay visible, while expenses, edits, repayments and membership changes are blocked until unarchived."
                : confirmState?.kind === "leave"
                  ? "Your existing balances remain preserved. After leaving, you can still view history up to departure and repayments involving you."
                  : "Their existing balances stay preserved and they will no longer see future group expenses or edits."
        }
        confirmLabel={
          confirmState?.kind === "delete"
            ? "Delete group"
            : confirmState?.kind === "dismiss"
              ? "Remove from list"
              : confirmState?.kind === "archive"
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
