import type { GroupsPageModel } from "./useGroupsPageModel";

type LedgerState = Pick<GroupsPageModel,
  "loading" | "loadingMore" | "refreshingHistory" | "loadError" | "isOnline" |
  "canLoadMore" | "activeFilters" | "search" | "expenses" | "settlements"
>;

export function isEmptyGroupLedger(state: LedgerState) {
  return state.isOnline && !state.loading && !state.loadingMore && !state.refreshingHistory &&
    !state.loadError && !state.canLoadMore && !state.activeFilters && !state.search &&
    state.expenses.length === 0 && state.settlements.length === 0;
}
