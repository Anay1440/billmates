import { balanceRecordSchema, type BalanceRecord } from "@billmates/schemas";
import {
  and,
  collection,
  onSnapshot,
  or,
  query,
  where,
  type QuerySnapshot,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import { useAppShell } from "../components/AppShell";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";
import { isViewerBalance } from "./viewerBalances";

export function useViewerBalances() {
  const { account, preview } = useAppShell();
  const { recordSnapshot } = useOffline();
  const [balances, setBalances] = useState<BalanceRecord[] | null>(
    preview?.balances ?? null,
  );
  const { uid } = account;
  const claims = JSON.stringify(account.claimedGuestIds);
  useEffect(() => {
    if (preview) return;
    const claimedGuestIds: string[] = JSON.parse(claims);
    let ignoreCache = false;
    void loadUserSnapshot<BalanceRecord[]>(uid, "home_balances").then(
      (cached) => {
        if (!ignoreCache && cached) setBalances(cached.data);
      },
    );

    const balances = collection(getServices().db, "balances");
    const authorized = where("authorizedUids", "array-contains", uid);
    const ids = [...new Set([uid, ...claimedGuestIds])];
    // Reserve one of Firestore's 30 disjunctions for linked records with a different personId.
    const allAuthorized = query(balances, authorized);
    const viewerQuery =
      ids.length < 30
        ? query(
            balances,
            and(
              authorized,
              or(where("uid", "==", uid), where("personId", "in", ids)),
            ),
          )
        : allAuthorized;
    const options = { includeMetadataChanges: true };
    function receive(snapshot: QuerySnapshot) {
      // A cached group query can contain just part of the overall balance.
      if (snapshot.metadata.fromCache) return;
      const loaded: BalanceRecord[] = [];
      for (const doc of snapshot.docs) {
        const parsed = balanceRecordSchema.safeParse(doc.data());
        if (
          parsed.success &&
          isViewerBalance(parsed.data, { uid, claimedGuestIds })
        ) {
          loaded.push(parsed.data);
        }
      }
      ignoreCache = true;
      setBalances(loaded);
      void recordSnapshot("home_balances", loaded);
    }
    let unsubscribe = onSnapshot(viewerQuery, options, receive, (error) => {
      // Keep balances available while the new composite indexes are building.
      if (
        viewerQuery !== allAuthorized &&
        error.code === "failed-precondition"
      ) {
        unsubscribe = onSnapshot(allAuthorized, options, receive);
      }
    });
    return () => {
      ignoreCache = true;
      unsubscribe();
    };
  }, [uid, claims, recordSnapshot, preview]);
  return balances;
}
