import { balanceRecordSchema, pairBalanceRecordSchema, type GroupSummary } from "@billmates/schemas";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { useAppShell } from "../components/AppShell";
import { getServices } from "../firebase";
import { loadUserSnapshot } from "../offline/db";
import { useOffline } from "../offline/OfflineContext";
import type { CurrencySignedAmount } from "./currencyGroups";
import { isActiveGroupMember } from "./groupFilters";
import { isPersonalGroupId } from "./personalGroup";
import { directGroupAmounts, isViewerBalance } from "./viewerBalances";

export function usesDirectPairs(group: GroupSummary, uid: string) {
  return !group.simplifyDebts || !isActiveGroupMember(group, uid);
}

function directoryKey(collectionName: string, id: string) {
  return "directory_" + collectionName + "_" + id;
}

// Only subscribe for visible shared groups. Home already listens for net balances.
export function useDirectoryAmounts(groups: readonly GroupSummary[], home: boolean) {
  const {
    account: { uid, claimedGuestIds },
    preview,
  } = useAppShell();
  const { recordSnapshot } = useOffline();
  const [amounts, setAmounts] = useState(new Map<string, CurrencySignedAmount[]>());
  const visible = groups.filter((group) => !isPersonalGroupId(group.groupId));
  const groupKey = JSON.stringify({
    balances: home
      ? []
      : visible
          .filter((g) => !usesDirectPairs(g, uid))
          .map((g) => g.groupId)
          .sort(),
    pairBalances: visible
      .filter((g) => usesDirectPairs(g, uid))
      .map((g) => g.groupId)
      .sort(),
  });

  useEffect(() => {
    const viewer = { uid, claimedGuestIds };
    const unsubscribers: (() => void)[] = [];
    let cancelled = false;
    function subscribe(name: string, batch: string[]) {
      const key = (id: string) => directoryKey(name, id);
      let received = false;
      for (const id of batch) {
        void loadUserSnapshot<CurrencySignedAmount[]>(uid, key(id)).then((cached) => {
          if (cached && !cancelled && !received)
            setAmounts((prev) => new Map(prev).set(key(id), cached.data));
        });
      }
      if (preview) return;
      const summaries = query(
        collection(getServices().db, name),
        where("authorizedUids", "array-contains", uid),
        where("groupId", "in", batch),
      );
      unsubscribers.push(
        onSnapshot(summaries, { includeMetadataChanges: true }, (snapshot) => {
          // The SDK cache may hold just one ledger from a multi-group batch.
          // Don't mark all the others settled until the server confirms the batch.
          if (snapshot.metadata.fromCache) return;
          received = true;
          const byGroup = new Map<string, CurrencySignedAmount[]>();
          const rows = snapshot.docs.map((doc) => doc.data());
          for (const id of batch) {
            const records = rows.filter((row) => row.groupId === id);
            const entries =
              name === "pairBalances"
                ? directGroupAmounts(
                    records.flatMap((row) => {
                      const result = pairBalanceRecordSchema.safeParse(row);
                      return result.success ? [result.data] : [];
                    }),
                    viewer,
                  )
                : records.flatMap((row) => {
                    const result = balanceRecordSchema.safeParse(row);
                    if (!result.success || !isViewerBalance(result.data, viewer)) return [];
                    return [{ currency: result.data.currency, amountMinor: result.data.netMinor }];
                  });
            byGroup.set(key(id), entries);
            void recordSnapshot(key(id), entries);
          }
          setAmounts((prev) => new Map([...prev, ...byGroup]));
        }),
      );
    }
    const idsByCollection: Record<string, string[]> = JSON.parse(groupKey);
    for (const [name, ids] of Object.entries(idsByCollection)) {
      for (let i = 0; i < ids.length; i += 30) subscribe(name, ids.slice(i, i + 30));
    }
    return () => {
      cancelled = true;
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  }, [groupKey, uid, claimedGuestIds, preview, recordSnapshot]);
  return (group: GroupSummary) =>
    amounts.get(
      directoryKey(usesDirectPairs(group, uid) ? "pairBalances" : "balances", group.groupId),
    );
}
