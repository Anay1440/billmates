import { useMemo } from "react";
import { useLedgerHistory } from "../common/useLedgerHistory";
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
    groupBalances,
    pairBalances,
    setInspectedExpense,
    setInspectedSettlement,
  } = state;
  function isMePerson(personId: string, uid: string | null): boolean {
    return personId === account.uid || uid === account.uid || account.claimedGuestIds.includes(personId);
  }

  const history = useLedgerHistory(
    account.uid,
    !state.gid || state.settingsOpen
      ? null
      : state.isPersonalGroup
        ? { kind: "personal", gid: state.gid }
        : { kind: "group", gid: state.gid, active: state.isActiveMember },
    { dateFrom: ledgerFilters.dateFrom, dateTo: ledgerFilters.dateTo },
  );
  const { expenses, settlements: groupSettlements } = history;
  useNotificationDeepLink({
    expenses,
    settlements: groupSettlements,
    onOpenExpense: setInspectedExpense,
    onOpenSettlement: setInspectedSettlement,
  });
  const shortName = useMemo(() => compactNames([
    ...members.map((m) => m.displayName),
    ...groupBalances.map((b) => b.displayName),
    ...pairBalances.flatMap((b) => [b.personLowName, b.personHighName]),
    ...expenses.flatMap((e) => [e.createdByName, ...e.participants.map((p) => p.displayName)]),
    ...groupSettlements.flatMap((s) => [s.fromName, s.toName]),
  ]), [members, groupBalances, pairBalances, expenses, groupSettlements]);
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
  const ledger = useMemo(
    () => buildLedgerGroups(expenses, groupSettlements, search, ledgerFilters, id => isMePerson(id, null)),
    [expenses, groupSettlements, search, ledgerFilters, account.uid, account.claimedGuestIds],
  );
  return {
    ...state,
    ...history,
    isMePerson,
    shortName,
    closeSearch,
    categories,
    deletedCount,
    activeFilters,
    ledger,
  };
}
export type GroupsPageModel = NonNullable<ReturnType<typeof useGroupsPageModel>>;
