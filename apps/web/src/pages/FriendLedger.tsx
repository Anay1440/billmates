import type { PublicProfile } from "@billmates/schemas";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import { LedgerHistoryList } from "../common/LedgerHistoryList";
import { DEFAULT_LEDGER_FILTERS } from "../common/ledgerEntries";
import { ExpenseDetailModal } from "../components/ExpenseDetailModal";
import { LedgerFilterSheet } from "../components/LedgerFilterSheet";
import { PendingDraftsList } from "../components/PendingDraftsList";
import { SettlementDetailModal } from "../components/SettlementDetailModal";
import { FriendLedgerHeader } from "./FriendLedgerHeader";
import type { FriendsPageModel } from "./useFriendsPageModel";
import { useFriendLedgerModel } from "./useFriendLedgerModel";
import { useFriendSchedules } from "./useFriendSchedules";

export function FriendLedger({
  model,
  pairId,
  friend,
  settingsOpen = false,
  settingsSection = "settings",
}: {
  model: FriendsPageModel;
  pairId: string;
  friend: PublicProfile;
  settingsOpen?: boolean;
  settingsSection?: "settings" | "recurring";
}) {
  const { account, openAddExpense, myPersonIds, getFriendOtherIds } = model;
  const friendOtherIds = getFriendOtherIds(friend.uid);
  const { schedules: friendSchedules, loading: schedulesLoading } = useFriendSchedules({
    accountUid: account.uid,
    myPersonIds,
    otherIds: friendOtherIds,
    enabled: settingsOpen,
  });

  const ledgerModel = useFriendLedgerModel({ model, friend });
  const {
    isOnline,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    matchingDrafts,
    loading,
    loadingMore,
    loadError,
    hasMore,
    loadMore,
    searchOpen,
    setSearchOpen,
    searchButton,
    search,
    setSearch,
    closeSearch,
    ledgerFilters,
    setLedgerFilters,
    filterSheetOpen,
    setFilterSheetOpen,
    activeFilters,
    ledger,
    categories,
    deletedCount,
    isMePerson,
    shortName,
    inspectedExpense,
    setInspectedExpense,
    inspectedSettlement,
    setInspectedSettlement,
  } = ledgerModel;

  return (
    <section aria-label={`Ledger with ${friend.displayName}`} className="space-y-5">
      <FriendLedgerHeader
        model={model}
        pairId={pairId}
        friend={friend}
        settingsOpen={settingsOpen}
        settingsSection={settingsSection}
        recurringSchedules={friendSchedules}
        schedulesLoading={schedulesLoading}
      />

      {!settingsOpen ? (
      <>
      <PendingDraftsList
        drafts={matchingDrafts}
        isOnline={isOnline}
        syncing={syncing}
        onSyncNow={() => void syncNow(true)}
        onRetryDraft={(id) => void retryNeedsReviewDraft(id)}
        onEditDraft={(draft) =>
          openAddExpense({
            scopeType: "standalone",
            counterpartyId: friend.uid,
            editingDraft: draft,
          })
        }
        onDiscardDraft={(id) => void discardDraft(id)}
      />

      <section
        aria-labelledby="friend-ledger-title"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="friend-ledger-title" className="text-lg font-bold tracking-tight">
              Ledger
            </h2>
            <p className="text-xs text-[var(--bm-text-muted)]">
              Non-group expenses and repayments
            </p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              ref={searchButton}
              aria-label="Search ledger"
              aria-expanded={searchOpen}
              className="expense-tool"
              onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            >
              <Search size={18} />
            </button>
            <button
              type="button"
              aria-label="Filter ledger"
              aria-haspopup="dialog"
              aria-expanded={filterSheetOpen}
              className={activeFilters ? "expense-tool active" : "expense-tool"}
              onClick={() => setFilterSheetOpen(true)}
            >
              <SlidersHorizontal size={18} />
            </button>
          </div>
        </div>

        {searchOpen ? (
          <div className="relative mt-3">
            <input
              autoComplete="off"
              type="search"
              data-search-clear
              aria-label="Search friend ledger"
              placeholder="Search expense, payer, repayment or tag"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Escape") closeSearch();
              }}
              className="w-full rounded-xl border border-[var(--bm-border)] px-3 py-2.5 text-sm"
            />
          </div>
        ) : null}

        {activeFilters ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {ledgerFilters.category ? (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                aria-label={"Remove filter " + ledgerFilters.category}
                onClick={() =>
                  setLedgerFilters((prev) => ({
                    ...prev,
                    category: "",
                  }))
                }
              >
                {ledgerFilters.category}
                <X size={14} />
              </button>
            ) : null}
            {(ledgerFilters.dateFrom || ledgerFilters.dateTo) ? (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                aria-label="Remove date range filter"
                onClick={() =>
                  setLedgerFilters((prev) => ({
                    ...prev,
                    dateFrom: "",
                    dateTo: "",
                  }))
                }
              >
                {ledgerFilters.dateFrom && ledgerFilters.dateTo
                  ? `${ledgerFilters.dateFrom} – ${ledgerFilters.dateTo}`
                  : ledgerFilters.dateFrom
                    ? `From ${ledgerFilters.dateFrom}`
                    : `Until ${ledgerFilters.dateTo}`}
                <X size={14} />
              </button>
            ) : null}
            {ledgerFilters.showDeleted ? (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                aria-label="Hide deleted and undone records"
                onClick={() =>
                  setLedgerFilters((prev) => ({
                    ...prev,
                    showDeleted: false,
                  }))
                }
              >
                Showing deleted & undone
                <X size={14} />
              </button>
            ) : null}
          </div>
        ) : null}

        {(search || activeFilters) ? (
          <div className="mt-2 flex items-center justify-between text-xs">
            <span role="status">
              {ledger.entries.length} of {ledger.totalCount} loaded entries
            </span>
            <button
              type="button"
              className="font-semibold underline cursor-pointer"
              onClick={() => {
                setSearch("");
                setLedgerFilters(DEFAULT_LEDGER_FILTERS);
              }}
            >
              Clear filters
            </button>
          </div>
        ) : null}

        {loading && ledger.groups.length === 0 ? (
          <p className="py-5 text-sm text-[var(--bm-text-muted)]">Loading ledger…</p>
        ) : ledger.groups.length === 0 ? (
          <p className="py-5 text-sm text-[var(--bm-text-muted)]">
            {search || activeFilters
              ? "No matching entries loaded."
              : ledger.hiddenDeletedCount > 0
                ? "No active entries loaded. Turn on deleted & undone records in Filters to view them."
                : `No non-group expenses or repayments with ${friend.displayName} yet.`}
          </p>
        ) : (
          <LedgerHistoryList
            groups={ledger.groups}
            isMePerson={isMePerson}
            shortName={shortName}
            onSelectExpense={setInspectedExpense}
            onSelectSettlement={setInspectedSettlement}
          />
        )}

        {loadError ? <p role="alert">Could not load older expenses. Try again.</p> : null}
        {hasMore ? (
          <button
            type="button"
            className="bm-back mt-3 cursor-pointer disabled:opacity-50"
            disabled={loadingMore || !isOnline}
            aria-busy={loadingMore || undefined}
            onClick={() => void loadMore()}
          >
            {loadingMore ? <Spinner size={14} /> : null}
            <span>{loadingMore ? "Loading…" : "Load older expenses"}</span>
          </button>
        ) : null}
      </section>

      <ExpenseDetailModal
        members={[]}
        expense={inspectedExpense}
        accountUid={account.uid}
        claimedGuestIds={account.claimedGuestIds}
        isActiveGroupMember={true}
        groupArchived={false}
        onClose={() => setInspectedExpense(null)}
        onEdit={(exp) => {
          openAddExpense({
            scopeType: "standalone",
            counterpartyId: friend.uid,
            editingExpense: exp,
            onCancel: () => setInspectedExpense(exp),
          });
        }}
        onDeleted={() => undefined}
      />

      <SettlementDetailModal
        settlement={inspectedSettlement}
        canEdit={Boolean(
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

      <LedgerFilterSheet
        open={filterSheetOpen}
        categories={categories}
        filters={ledgerFilters}
        deletedCount={deletedCount}
        onApply={setLedgerFilters}
        onClose={() => setFilterSheetOpen(false)}
      />
      </>
      ) : null}
    </section>
  );
}
