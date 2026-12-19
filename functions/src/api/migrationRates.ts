import {
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
} from "@billmates/core";
import {
  exchangeRateSnapshotSchema,
  getExchangeRatesInputSchema,
  getExchangeRatesResultSchema,
  type ExchangeRateSnapshot,
} from "@billmates/schemas";
import { db } from "../admin";
import { parseInput } from "../common/auth";

const EXCHANGE_RATE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const EXCHANGE_RATE_FETCH_TIMEOUT_MS = 4000;
const DEFAULT_EXCHANGE_RATE_URL_BASE = "https://open.er-api.com/v6/latest";

function summarizeExchangeRateCoverage(snapshot: ExchangeRateSnapshot) {
  const missingCurrencies: CurrencyCode[] = [];
  for (const c of SUPPORTED_CURRENCIES) {
    if (c.code === snapshot.baseCurrency) continue;
    const rate = snapshot.rates[c.code];
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      missingCurrencies.push(c.code);
    }
  }
  return {
    complete: missingCurrencies.length === 0,
    missingCurrencies,
  };
}

async function fetchLiveExchangeRates(
  baseCurrency: CurrencyCode,
): Promise<ExchangeRateSnapshot | null> {
  const overrideUrl = process.env.BILLMATES_EXCHANGE_RATE_URL?.trim();
  if (overrideUrl === "disabled") return null;

  const url = overrideUrl
    ? overrideUrl.replace("{base}", baseCurrency)
    : `${DEFAULT_EXCHANGE_RATE_URL_BASE}/${encodeURIComponent(baseCurrency)}`;

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    EXCHANGE_RATE_FETCH_TIMEOUT_MS,
  );
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      result?: string;
      base_code?: string;
      time_last_update_utc?: string;
      rates?: Record<string, unknown>;
    };
    const rawRates = data?.rates;
    if (!rawRates || typeof rawRates !== "object") return null;
    const filteredRates: Record<string, number> = { [baseCurrency]: 1 };
    for (const c of SUPPORTED_CURRENCIES) {
      const val = rawRates[c.code];
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        filteredRates[c.code] = val;
      }
    }
    const nowIso = new Date().toISOString();
    const parsedTime = data.time_last_update_utc
      ? Date.parse(data.time_last_update_utc)
      : Number.NaN;
    const rateDate = Number.isNaN(parsedTime)
      ? nowIso.slice(0, 10)
      : new Date(parsedTime).toISOString().slice(0, 10);

    return exchangeRateSnapshotSchema.parse({
      baseCurrency,
      rates: filteredRates,
      provider: "ExchangeRate-API (open.er-api.com)",
      fetchedAt: nowIso,
      rateDate,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function executeGetExchangeRates(args: {
  actorUid: string;
  rawInput: unknown;
}) {
  const input = parseInput(getExchangeRatesInputSchema, args.rawInput);
  const rateRef = db.collection("exchangeRates").doc(input.baseCurrency);
  const cachedSnap = await rateRef.get();
  const cachedParsed = cachedSnap.exists
    ? exchangeRateSnapshotSchema.safeParse(cachedSnap.data())
    : null;
  const cached = cachedParsed?.success ? cachedParsed.data : null;

  const nowMs = Date.now();
  const isFresh =
    cached !== null &&
    nowMs - Date.parse(cached.fetchedAt) < EXCHANGE_RATE_CACHE_TTL_MS;

  if (cached && isFresh && !input.forceRefresh) {
    const coverage = summarizeExchangeRateCoverage(cached);
    return getExchangeRatesResultSchema.parse({
      ...cached,
      cached: true,
      stale: false,
      ...coverage,
    });
  }

  const live = await fetchLiveExchangeRates(input.baseCurrency);
  if (live) {
    await rateRef.set(live);
    const coverage = summarizeExchangeRateCoverage(live);
    return getExchangeRatesResultSchema.parse({
      ...live,
      cached: false,
      stale: false,
      ...coverage,
    });
  }

  if (cached) {
    const coverage = summarizeExchangeRateCoverage(cached);
    return getExchangeRatesResultSchema.parse({
      ...cached,
      cached: true,
      stale: true,
      ...coverage,
    });
  }

  const nowIso = new Date(nowMs).toISOString();
  const emptySnapshot = exchangeRateSnapshotSchema.parse({
    baseCurrency: input.baseCurrency,
    rates: { [input.baseCurrency]: 1 },
    provider: "unavailable",
    fetchedAt: nowIso,
    rateDate: nowIso.slice(0, 10),
  });
  const coverage = summarizeExchangeRateCoverage(emptySnapshot);
  return getExchangeRatesResultSchema.parse({
    ...emptySnapshot,
    cached: false,
    stale: true,
    ...coverage,
  });
}
