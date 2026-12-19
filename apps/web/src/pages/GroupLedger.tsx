import { Search, SlidersHorizontal, X } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import { PendingDraftsList } from "../components/PendingDraftsList";
import { RecurringSchedulesCard } from "../components/RecurringSchedulesCard";
import { DEFAULT_LEDGER_FILTERS } from "../common/ledgerEntries";
import { GroupHistory } from "./GroupHistory";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function GroupLedger({ model }: { model: GroupsPageModel }) {
  const {
    openAddExpense,
    selectedGroup,
    isPersonalGroup,
    isActiveMember,
    isOnline,
    pendingDrafts,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    searchOpen,
    setSearchOpen,
    searchButton,
    search,
    setSearch,
    ledgerFilters,
    setLedgerFilters,
    filterSheetOpen,
    setFilterSheetOpen,
    page,
    loadingMore,
    loadError,
    groupSchedules,
    closeSearch,
    activeFilters,
    ledger,
    loadMore,
  } = model;
  if (!selectedGroup) return null;
  return (
    <>
      <PendingDraftsList
        drafts={pendingDrafts.filter((d) =>
          isPersonalGroup
            ? d.displaySummary.scopeType === "personal"
            : d.displaySummary.groupId === selectedGroup.groupId,
        )}
        isOnline={isOnline}
        syncing={syncing}
        onSyncNow={() => void syncNow(true)}
        onRetryDraft={(id) => void retryNeedsReviewDraft(id)}
        onEditDraft={(draft) =>
          openAddExpense({
            groupId: isPersonalGroup ? null : (draft.payload.groupId ?? selectedGroup.groupId),
            scopeType: isPersonalGroup ? "personal" : draft.payload.scopeType,
            editingDraft: draft,
          })
        }
        onDiscardDraft={(id) => void discardDraft(id)}
      />

      <section
        aria-labelledby="group-ledger-title"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="group-ledger-title" className="text-lg font-bold tracking-tight">
            Ledger
          </h2>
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
        {searchOpen && (
          <div className="relative mt-3">
            <input
              autoComplete="off"
              type="search"
              data-search-clear
              aria-label="Search group ledger"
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
        )}
        {activeFilters && (
          <div className="mt-3 flex flex-wrap gap-2">
            {ledgerFilters.category && (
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
            )}
            {(ledgerFilters.dateFrom || ledgerFilters.dateTo) && (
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
            )}
            {ledgerFilters.showDeleted && (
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
            )}
          </div>
        )}
        {(search || activeFilters) && (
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
        )}
        {ledger.groups.length === 0 ? (
          <p className="py-5 text-sm text-[var(--bm-text-muted)]">
            {search || activeFilters
              ? "No matching entries loaded."
              : ledger.hiddenDeletedCount > 0
                ? "No active entries loaded. Turn on deleted & undone records in Filters to view them."
                : isPersonalGroup
                  ? "No personal expenses recorded yet."
                  : "No expenses or repayments recorded yet."}
          </p>
        ) : (
          <GroupHistory model={model} />
        )}

        {loadError && <p role="alert">Could not load older expenses. Try again.</p>}
        {page?.size === 25 && (
          <button
            type="button"
            className="bm-back cursor-pointer disabled:opacity-50"
            disabled={loadingMore || !isOnline}
            aria-busy={loadingMore || undefined}
            onClick={() => void loadMore()}
          >
            {loadingMore ? <Spinner size={14} /> : null}
            <span>{loadingMore ? "Loading…" : "Load older expenses"}</span>
          </button>
        )}
      </section>
      <RecurringSchedulesCard
        schedules={groupSchedules}
        canManage={isActiveMember}
        groupArchived={selectedGroup.archived}
      />
    </>
  );
}
