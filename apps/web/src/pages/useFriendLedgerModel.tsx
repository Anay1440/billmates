import {
  expenseSchema,
  settlementSchema,
  type ExpenseRecord,
  type PublicProfile,
  type SettlementRecord,
} from "@billmates/schemas";
import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_LEDGER_FILTERS,
  buildLedgerGroups,
  hasActiveLedgerFilters,
  type LedgerFilters,
} from "../common/ledgerEntries";
import { compactNames } from "../common/ledgerNames";
import { useNotificationDeepLink } from "../common/useNotificationDeepLink";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { expenseInvolvesPair, friendPairScopeIds } from "../utils/friendFilter";
import type { FriendsPageModel } from "./useFriendsPageModel";

const PAGE_SIZE = 25;

export function useFriendLedgerModel({
  model,
  friend,
}: {
  model: FriendsPageModel;
  friend: PublicProfile;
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
  const scopeIds = useMemo(
    () => friendPairScopeIds(Array.from(myPersonIds), Array.from(otherIdSet)),
    [myIdsKey, otherIdsKey],
  );
  const primaryScopeId = scopeIds[0] ?? null;

  const [pairExpenses, setPairExpenses] = useState<ExpenseRecord[]>([]);
  const [sharedExpenses, setSharedExpenses] = useState<ExpenseRecord[]>([]);
  const [olderExpenses, setOlderExpenses] = useState<ExpenseRecord[]>([]);
  const [settlementsByScope, setSettlementsByScope] = useState<
    Record<string, SettlementRecord[]>
  >({});

  const [lastPairDoc, setLastPairDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [pairPageSize, setPairPageSize] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const historyVersion = useRef(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [ledgerFilters, setLedgerFilters] = useState<LedgerFilters>(DEFAULT_LEDGER_FILTERS);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [inspectedExpense, setInspectedExpense] = useState<ExpenseRecord | null>(null);
  const [inspectedSettlement, setInspectedSettlement] = useState<SettlementRecord | null>(null);

  useEffect(() => {
    setPairExpenses([]);
    setSharedExpenses([]);
    setOlderExpenses([]);
    setSettlementsByScope({});
    setLastPairDoc(null);
    setPairPageSize(0);
    setLoading(true);
    setLoadError(false);

    const { db } = getServices();
    const unsubs: Array<() => void> = [];

    if (primaryScopeId) {
      const pairExpQ = query(
        collection(db, "expenses"),
        where("authorizedUids", "array-contains", account.uid),
        where("scopeId", "==", primaryScopeId),
        orderBy("createdAt", "desc"),
        limit(PAGE_SIZE),
      );
      unsubs.push(
        onSnapshot(
          pairExpQ,
          (snap) => {
            if (snap.metadata.fromCache && snap.empty) return;
            const list: ExpenseRecord[] = [];
            for (const docSnap of snap.docs) {
              const parsed = expenseSchema.safeParse(docSnap.data());
              if (parsed.success) list.push(parsed.data);
            }
            historyVersion.current += 1;
            setPairExpenses(list);
            setOlderExpenses([]);
            setPairPageSize(snap.size);
            setLastPairDoc(snap.docs.at(-1) ?? null);
            setLoadError(false);
            setLoading(false);
          },
          () => {
            setLoadError(true);
            setLoading(false);
          },
        ),
      );
    } else {
      setLoading(false);
    }

    // Also capture 3+ person standalone expenses or claimed-guest expenses involving both people.
    const standaloneExpQ = query(
      collection(db, "expenses"),
      where("authorizedUids", "array-contains", account.uid),
      where("scopeType", "==", "standalone"),
      orderBy("createdAt", "desc"),
      limit(50),
    );
    unsubs.push(
      onSnapshot(
        standaloneExpQ,
        (snap) => {
          if (snap.metadata.fromCache && snap.empty) return;
          const list: ExpenseRecord[] = [];
          for (const docSnap of snap.docs) {
            const parsed = expenseSchema.safeParse(docSnap.data());
            if (parsed.success && expenseInvolvesPair(parsed.data, myPersonIds, otherIdSet)) {
              list.push(parsed.data);
            }
          }
          setSharedExpenses(list);
          setLoading(false);
        },
        () => {
          setLoading(false);
        },
      ),
    );

    for (const scopeId of scopeIds) {
      const setQ = query(
        collection(db, "settlements"),
        where("authorizedUids", "array-contains", account.uid),
        where("scopeId", "==", scopeId),
        orderBy("createdAt", "desc"),
        limit(PAGE_SIZE),
      );
      unsubs.push(
        onSnapshot(
          setQ,
          (snap) => {
            if (snap.metadata.fromCache && snap.empty) return;
            const list: SettlementRecord[] = [];
            for (const docSnap of snap.docs) {
              const parsed = settlementSchema.safeParse(docSnap.data());
              if (parsed.success) list.push(parsed.data);
            }
            setSettlementsByScope((prev) => ({ ...prev, [scopeId]: list }));
          },
          () => {
            setLoadError(true);
          },
        ),
      );
    }

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [account.uid, primaryScopeId, scopeIds.join(","), myIdsKey, otherIdsKey]);

  async function loadMore() {
    if (!primaryScopeId || !lastPairDoc || loadingMore || !isOnline) return;
    const version = historyVersion.current;
    setLoadingMore(true);
    setLoadError(false);
    try {
      const { db } = getServices();
      const nextQ = query(
        collection(db, "expenses"),
        where("authorizedUids", "array-contains", account.uid),
        where("scopeId", "==", primaryScopeId),
        orderBy("createdAt", "desc"),
        startAfter(lastPairDoc),
        limit(PAGE_SIZE),
      );
      const snap = await getDocs(nextQ);
      if (historyVersion.current !== version) return;
      const list: ExpenseRecord[] = [];
      for (const docSnap of snap.docs) {
        const parsed = expenseSchema.safeParse(docSnap.data());
        if (parsed.success) list.push(parsed.data);
      }
      setOlderExpenses((prev) => [...prev, ...list]);
      setPairPageSize(snap.size);
      setLastPairDoc(snap.docs.at(-1) ?? lastPairDoc);
    } catch {
      if (historyVersion.current === version) setLoadError(true);
    } finally {
      if (historyVersion.current === version) setLoadingMore(false);
    }
  }

  const expenses = useMemo(() => {
    const byId = new Map<string, ExpenseRecord>();
    for (const exp of [...pairExpenses, ...sharedExpenses, ...olderExpenses]) {
      byId.set(exp.expenseId, exp);
    }
    return Array.from(byId.values());
  }, [pairExpenses, sharedExpenses, olderExpenses]);

  const settlements = useMemo(() => {
    const byId = new Map<string, SettlementRecord>();
    for (const list of Object.values(settlementsByScope)) {
      for (const s of list) byId.set(s.settlementId, s);
    }
    return Array.from(byId.values());
  }, [settlementsByScope]);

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
    loading,
    loadingMore,
    loadError,
    hasMore: pairPageSize === PAGE_SIZE,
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
  };
}
