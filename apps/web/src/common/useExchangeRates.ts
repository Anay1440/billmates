import { useCallback, useEffect, useState } from "react";
import type { CurrencyCode } from "@billmates/core";
import {
  exchangeRateSnapshotSchema,
  type GetExchangeRatesResult,
} from "@billmates/schemas";
import { useAuth } from "../context/AuthContext";
import { loadUserSnapshot, saveUserSnapshot } from "../offline/db";
import { useOffline } from "../offline/OfflineContext";

/**
 * Loads cached exchange rates for `baseCurrency` from IndexedDB and fetches
 * fresh rates when `enabled` (e.g. multiple/foreign currencies are present)
 * and the client is online. Never throws — falls back to cached/null.
 */
export function useExchangeRates(
  uid: string,
  baseCurrency: CurrencyCode,
  enabled: boolean,
) {
  const { getExchangeRates } = useAuth();
  const { isOnline } = useOffline();
  const [rateInfo, setRateInfo] = useState<GetExchangeRatesResult | null>(null);
  const [ratesRefreshing, setRatesRefreshing] = useState(false);

  const refreshRates = useCallback(
    async (forceRefresh = false) => {
      if (!isOnline) return;
      setRatesRefreshing(true);
      try {
        const res = await getExchangeRates({
          baseCurrency,
          forceRefresh,
        });
        setRateInfo(res);
        void saveUserSnapshot(uid, `exchange_rates_${baseCurrency}`, res).catch(
          () => undefined,
        );
      } catch {
        // Keep cached snapshot if offline or unavailable.
      } finally {
        setRatesRefreshing(false);
      }
    },
    [baseCurrency, getExchangeRates, isOnline, uid],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cached = await loadUserSnapshot<unknown>(
        uid,
        `exchange_rates_${baseCurrency}`,
      ).catch(() => null);
      if (cancelled) return;
      if (!cached?.data) {
        setRateInfo(null);
        return;
      }
      const parsed = exchangeRateSnapshotSchema.safeParse(cached.data);
      if (parsed.success) {
        setRateInfo({
          ...parsed.data,
          cached: true,
          stale: false,
          complete: true,
          missingCurrencies: [],
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, baseCurrency]);

  useEffect(() => {
    if (!enabled || !isOnline) return;
    if (rateInfo && rateInfo.baseCurrency === baseCurrency) return;
    void refreshRates(false);
  }, [enabled, isOnline, rateInfo, baseCurrency, refreshRates]);

  return {
    rateInfo: rateInfo?.baseCurrency === baseCurrency ? rateInfo : null,
    ratesRefreshing,
    refreshRates,
  };
}
