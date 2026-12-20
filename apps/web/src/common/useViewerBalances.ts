import { balanceRecordSchema, type BalanceRecord } from "@billmates/schemas";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { useAppShell } from "../components/AppShell";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";
import { isViewerBalance } from "./viewerBalances";

export function useViewerBalances() {
  const { account, preview } = useAppShell();
  const { recordSnapshot } = useOffline();
  const [balances, setBalances] = useState<BalanceRecord[] | null>(preview?.balances ?? null);
  const { uid, claimedGuestIds } = account;
  useEffect(() => {
    if (preview) return;
    let ignoreCache = false;
    void loadUserSnapshot<BalanceRecord[]>(uid, "home_balances").then((cached) => {
      if (!ignoreCache && cached) setBalances(cached.data);
    });

    const balancesQuery = query(
      collection(getServices().db, "balances"),
      where("authorizedUids", "array-contains", uid),
    );
    const unsubscribe = onSnapshot(balancesQuery, (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const loaded: BalanceRecord[] = [];
      for (const doc of snapshot.docs) {
        const parsed = balanceRecordSchema.safeParse(doc.data());
        if (parsed.success && isViewerBalance(parsed.data, { uid, claimedGuestIds })) {
          loaded.push(parsed.data);
        }
      }
      ignoreCache = true;
      setBalances(loaded);
      void recordSnapshot("home_balances", loaded);
    });
    return () => {
      ignoreCache = true;
      unsubscribe();
    };
  }, [uid, claimedGuestIds, recordSnapshot, preview]);
  return balances;
}
