import {
  type ExpenseRecord,
  type PublicProfile,
  type SettlementRecord,
} from "@billmates/schemas";
import { useLedgerHistory } from "../common/useLedgerHistory";
import { useMemo, useRef, useState } from "react";
import {
  DEFAULT_LEDGER_FILTERS,
  buildLedgerGroups,
  hasActiveLedgerFilters,
  type LedgerFilters,
} from "../common/ledgerEntries";
import { compactNames } from "../common/ledgerNames";
import { useNotificationDeepLink } from "../common/useNotificationDeepLink";
import { useOffline } from "../offline/OfflineContext";
import type { FriendsPageModel } from "./useFriendsPageModel";

export function useFriendLedgerModel({
  model,
  friend,
  settingsOpen,
}: {
  model: FriendsPageModel;
  friend: PublicProfile;
  settingsOpen: boolean;
}) {
  const { account, myPersonIds, getFriendOtherIds } = model;
  const { isOnline, pendingDrafts, syncing, syncNow, retryNeedsReviewDraft, discardDraft } =
    useOffline();

  const myIdsKey = Array.from(myPersonIds).sort().join(",");
  const otherIdSet = useMemo(
    () => getFriendOtherIds(friend.uid),
    [friend.uid, model.guests],
  );
  const otherIdsKey = Array.from(otherIdSet).sort().join(",");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [ledgerFilters, setLedgerFilters] = useState<LedgerFilters>(DEFAULT_LEDGER_FILTERS);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [inspectedExpense, setInspectedExpense] = useState<ExpenseRecord | null>(null);
  const [inspectedSettlement, setInspectedSettlement] = useState<SettlementRecord | null>(null);
  const history = useLedgerHistory(
    account.uid,
    settingsOpen
      ? null
      : {
          kind: "friend",
          mine: [...myPersonIds].sort(),
          theirs: [...otherIdSet].sort(),
        },
    { dateFrom: ledgerFilters.dateFrom, dateTo: ledgerFilters.dateTo },
  );
  const { expenses, settlements } = history;

  const isMePerson = (personId: string, uid: string | null) =>
    myPersonIds.has(personId) || Boolean(uid && myPersonIds.has(uid));

  const ledger = useMemo(
    () =>
      buildLedgerGroups(expenses, settlements, search, ledgerFilters, (id) =>
        myPersonIds.has(id),
      ),
    [expenses, settlements, search, ledgerFilters, myIdsKey],
  );

  const categories = useMemo(
    () =>
      Array.from(
        new Set(expenses.map((e) => e.category).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b)),
    [expenses],
  );

  const deletedCount = useMemo(
    () =>
      expenses.filter((e) => e.status === "deleted").length +
      settlements.filter((s) => s.status === "deleted").length,
    [expenses, settlements],
  );

  const matchingDrafts = useMemo(
    () =>
      pendingDrafts.filter(
        (d) =>
          d.payload.scopeType === "standalone" &&
          (d.payload.participantIds?.some((id) => otherIdSet.has(id)) ?? false),
      ),
    [pendingDrafts, otherIdsKey],
  );

  const shortName = useMemo(() => {
    const names = [
      account.displayName,
      friend.displayName,
      ...expenses.flatMap((e) => [e.createdByName, ...e.participants.map((p) => p.displayName)]),
      ...settlements.flatMap((s) => [s.fromName, s.toName]),
    ];
    return compactNames(names);
  }, [account.displayName, friend.displayName, expenses, settlements]);
  const activeFilters = hasActiveLedgerFilters(ledgerFilters);

  useNotificationDeepLink({
    expenses,
    settlements,
    onOpenExpense: setInspectedExpense,
    onOpenSettlement: setInspectedSettlement,
  });

  function closeSearch() {
    setSearch("");
    setSearchOpen(false);
    searchButton.current?.focus();
  }

  return {
    isOnline,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    matchingDrafts,
    ...history,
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
  };
}
