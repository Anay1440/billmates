import { Activity } from "lucide-react";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { ExpenseDetailModal } from "../components/ExpenseDetailModal";
import { PendingDraftsList } from "../components/PendingDraftsList";
import { SettlementDetailModal } from "../components/SettlementDetailModal";
import { ActivityTimeline } from "./ActivityTimeline";
import { useActivityPageModel } from "./useActivityPageModel";

export function ActivityPage() {
  const model = useActivityPageModel();
  const {
    account,
    openAddExpense,
    isOnline,
    pendingDrafts,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    undoing,
    undoError,
    setUndoError,
    pendingUndo,
    setPendingUndo,
    undo,
    filter,
    setFilter,
    loading,
    inspectedExpense,
    setInspectedExpense,
    inspectedSettlement,
    setInspectedSettlement,
    shortName,
    timeline,
    inspectedGroup,
  } = model;
  const isMePerson = (personId: string) =>
    personId === account.uid || account.claimedGuestIds.includes(personId);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Activity</h1>
          <p className="text-sm text-[var(--bm-text-muted)]">
            Recent expenses, personal entries and repayments
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "expenses", label: "Expenses" },
              { id: "settlements", label: "Repayments" },
              { id: "personal", label: "Personal" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                filter === tab.id
                  ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                  : "border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-text-muted)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-sm text-[var(--bm-text-muted)]">
          Loading activity…
        </div>
      ) : null}

      <PendingDraftsList
        drafts={pendingDrafts}
        isOnline={isOnline}
        syncing={syncing}
        onSyncNow={() => void syncNow(true)}
        onRetryDraft={(id) => void retryNeedsReviewDraft(id)}
        onEditDraft={(draft) =>
          openAddExpense({
            groupId: draft.payload.groupId ?? null,
            scopeType: draft.payload.scopeType,
            editingDraft: draft,
          })
        }
        onDiscardDraft={(id) => void discardDraft(id)}
      />

      {undoError && <p role="alert">{undoError}</p>}
      {model.pageError && <p role="alert">{model.pageError}</p>}
      {!loading && !model.pageError && !model.hasOlder && timeline.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface)] p-8 text-center">
          <Activity size={28} className="mx-auto text-[var(--bm-text-muted)]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold">{!isOnline ? "No saved activity" : filter === "all" ? "No ledger activity yet" : "No matching activity"}</h2>
          <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
            {!isOnline ? "Reconnect to refresh your activity." : filter === "all"
              ? "Add an expense from the app or a connected MCP assistant to see it here."
              : "Choose a different filter to see more activity."}
          </p>
        </div>
      ) : (
        <ActivityTimeline model={model} />
      )}

      {model.retry ? (
        <button type="button" className="bm-back cursor-pointer disabled:opacity-50" onClick={model.retry}>Retry</button>
      ) : model.hasOlder && !loading ? (
        <div className="space-y-2 text-center">
          {!timeline.length && <p role="status">No matching entries in this page.</p>}
          <button
            type="button"
            className="bm-back cursor-pointer disabled:opacity-50"
            disabled={!model.canLoad || model.loadingOlder}
            aria-busy={model.loadingOlder}
            onClick={model.loadOlder}
          >
            {model.loadingOlder ? "Loading older…" : "Load older"}
          </button>
          {!isOnline && <p className="text-sm text-[var(--bm-text-muted)]">Reconnect to load older activity.</p>}
        </div>
      ) : null}

      <ExpenseDetailModal
        expense={inspectedExpense}
        accountUid={account.uid}
        claimedGuestIds={account.claimedGuestIds}
        isActiveGroupMember={
          inspectedGroup
            ? (inspectedGroup.activeMemberUids ?? inspectedGroup.memberUids).includes(account.uid)
            : false
        }
        groupArchived={Boolean(inspectedGroup?.archived)}
        onClose={() => setInspectedExpense(null)}
        onEdit={(exp) =>
          openAddExpense({
            groupId: exp.groupId,
            editingExpense: exp,
            onExpenseSaved: model.replaceExpense,
            onCancel: () => setInspectedExpense(exp),
          })
        }
        onDeleted={result => model.replaceExpense(result.expense)}
      />

      <SettlementDetailModal
        settlement={inspectedSettlement}
        canEdit={Boolean(
          inspectedSettlement &&
            (isMePerson(inspectedSettlement.fromPersonId) || isMePerson(inspectedSettlement.toPersonId)),
        )}
        fromLabel={
          inspectedSettlement
            ? isMePerson(inspectedSettlement.fromPersonId)
              ? "You"
              : shortName(inspectedSettlement.scopeId, inspectedSettlement.fromName)
            : ""
        }
        toLabel={
          inspectedSettlement
            ? isMePerson(inspectedSettlement.toPersonId)
              ? "You"
              : shortName(inspectedSettlement.scopeId, inspectedSettlement.toName)
            : ""
        }
        onClose={() => setInspectedSettlement(null)}
        onUpdated={(_, row) => model.replaceSettlement(row)}
      />

      <ConfirmDialog
        open={pendingUndo !== null}
        title={pendingUndo ? `Undo import in ${pendingUndo.groupName}?` : "Undo import?"}
        description="Edited records and group members will be kept."
        confirmLabel={pendingUndo?.job.undoIndex ? "Resume undo" : "Undo import"}
        busy={Boolean(pendingUndo && undoing === pendingUndo.job.importId)}
        error={undoError || null}
        onConfirm={() => {
          if (pendingUndo) void undo(pendingUndo.job);
        }}
        onCancel={() => {
          if (!undoing) {
            setPendingUndo(null);
            setUndoError("");
          }
        }}
      />
    </div>
  );
}
