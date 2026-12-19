import { expenseSchema } from "@billmates/schemas";
import { getDocs, query, startAfter } from "firebase/firestore";
import { buildLedgerGroups, hasActiveLedgerFilters } from "../common/ledgerEntries";
import { compactNames } from "../common/ledgerNames";
import { useNotificationDeepLink } from "../common/useNotificationDeepLink";
import { useGroupActions } from "./useGroupActions";
import { useGroupState } from "./useGroupState";
import { useGroupSubscriptions } from "./useGroupSubscriptions";

export function useGroupsPageModel(props: Parameters<typeof useGroupState>[0]) {
  const state = useGroupActions(useGroupSubscriptions(useGroupState(props)));
  const {
    account,
    members,
    setSearchOpen,
    searchButton,
    search,
    setSearch,
    ledgerFilters,
    historyVersion,
    page,
    setPage,
    older,
    setOlder,
    loadingMore,
    setLoadingMore,
    setLoadError,
    groupBalances,
    pairBalances,
    groupExpenses,
    groupSettlements,
    setInspectedExpense,
    setInspectedSettlement,
  } = state;
  function isMePerson(personId: string, uid: string | null): boolean {
    return personId === account.uid || uid === account.uid || account.claimedGuestIds.includes(personId);
  }

  const expenses = [...groupExpenses, ...older];
  useNotificationDeepLink({
    expenses,
    settlements: groupSettlements,
    onOpenExpense: setInspectedExpense,
    onOpenSettlement: setInspectedSettlement,
  });
  const shortName = compactNames([
    ...members.map((m) => m.displayName),
    ...groupBalances.map((b) => b.displayName),
    ...pairBalances.flatMap((b) => [b.personLowName, b.personHighName]),
    ...expenses.flatMap((e) => [e.createdByName, ...e.participants.map((p) => p.displayName)]),
    ...groupSettlements.flatMap((s) => [s.fromName, s.toName]),
  ]);
  function closeSearch() {
    setSearch("");
    setSearchOpen(false);
    searchButton.current?.focus();
  }
  const categories = Array.from(
    new Set([...expenses.map((e) => e.category), ledgerFilters.category].filter(Boolean)),
  ).sort();
  const deletedCount =
    expenses.filter((e) => e.status === "deleted").length +
    groupSettlements.filter((s) => s.status === "deleted").length;
  const activeFilters = hasActiveLedgerFilters(ledgerFilters);
  const ledger = buildLedgerGroups(expenses, groupSettlements, search, ledgerFilters, (id) =>
    isMePerson(id, null),
  );
  async function loadMore() {
    if (!page || loadingMore) return;
    const version = historyVersion.current;
    setLoadingMore(true);
    setLoadError(false);
    try {
      const next = await getDocs(query(page.query, startAfter(page.docs[page.size - 1])));
      if (version !== historyVersion.current) return;
      const rows = next.docs.flatMap((doc) => {
        const result = expenseSchema.safeParse(doc.data());
        return result.success ? [result.data] : [];
      });
      setOlder((prev) => [...prev, ...rows]);
      setPage(next);
    } catch {
      if (version === historyVersion.current) setLoadError(true);
    } finally {
      setLoadingMore(false);
    }
  }
  return {
    ...state,
    isMePerson,
    expenses,
    shortName,
    closeSearch,
    categories,
    deletedCount,
    activeFilters,
    ledger,
    loadMore,
  };
}
export type GroupsPageModel = NonNullable<ReturnType<typeof useGroupsPageModel>>;
