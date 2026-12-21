/** Allocate leftover minor units in input order, deterministically. */
export function splitEqually(totalMinor: number, count: number): number[] {
  if (
    !Number.isSafeInteger(totalMinor) ||
    totalMinor < 0 ||
    !Number.isSafeInteger(count) ||
    count < 1
  ) {
    throw new RangeError(
      "Expected nonnegative minor units and a positive participant count",
    );
  }
  const share = Math.floor(totalMinor / count);
  return Array.from(
    { length: count },
    (_, i) => share + Number(i < totalMinor % count),
  );
}

export interface CurrencyDefinition {
  readonly code: CurrencyCode;
  readonly name: string;
  readonly symbol: string;
  readonly minorUnits: 0 | 2;
}

export const SUPPORTED_CURRENCIES = [
  { code: "INR", name: "Indian Rupee", symbol: "₹", minorUnits: 2 },
  { code: "USD", name: "US Dollar", symbol: "$", minorUnits: 2 },
  { code: "EUR", name: "Euro", symbol: "€", minorUnits: 2 },
  { code: "GBP", name: "British Pound", symbol: "£", minorUnits: 2 },
  { code: "AUD", name: "Australian Dollar", symbol: "A$", minorUnits: 2 },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$", minorUnits: 2 },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", minorUnits: 2 },
  { code: "AED", name: "UAE Dirham", symbol: "AED", minorUnits: 2 },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", minorUnits: 0 },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF", minorUnits: 2 },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$", minorUnits: 2 },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$", minorUnits: 2 },
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]["code"];

const CURRENCY_BY_CODE = new Map<string, CurrencyDefinition>(
  SUPPORTED_CURRENCIES.map((item) => [item.code, item]),
);

const REGION_TO_CURRENCY: Record<string, CurrencyCode> = {
  AE: "AED",
  AT: "EUR",
  AU: "AUD",
  BE: "EUR",
  CA: "CAD",
  CH: "CHF",
  CY: "EUR",
  DE: "EUR",
  EE: "EUR",
  ES: "EUR",
  FI: "EUR",
  FR: "EUR",
  GB: "GBP",
  GR: "EUR",
  HK: "HKD",
  HR: "EUR",
  IE: "EUR",
  IN: "INR",
  IT: "EUR",
  JP: "JPY",
  LI: "CHF",
  LT: "EUR",
  LU: "EUR",
  LV: "EUR",
  MT: "EUR",
  NL: "EUR",
  NZ: "NZD",
  PT: "EUR",
  SG: "SGD",
  SI: "EUR",
  SK: "EUR",
  UK: "GBP",
  US: "USD",
};

export interface CurrencySuggestion {
  readonly currency: CurrencyCode | null;
  readonly certain: boolean;
  readonly region: string | null;
}

export function getCurrencyDefinition(code: string): CurrencyDefinition | undefined {
  return CURRENCY_BY_CODE.get(code.toUpperCase());
}

export function formatMinorUnits(
  minorUnits: number,
  currencyCode: string,
  locale = "en-US",
): string {
  const def = getCurrencyDefinition(currencyCode);
  const decimals = def?.minorUnits ?? 2;
  const divisor = 10 ** decimals;
  const isWhole = minorUnits % divisor === 0;
  const effectiveLocale =
    currencyCode === "INR" && locale === "en-US" ? "en-IN" : locale;
  return new Intl.NumberFormat(effectiveLocale, {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: isWhole ? 0 : decimals,
    maximumFractionDigits: isWhole ? 0 : decimals,
  }).format(minorUnits / divisor);
}

/**
 * Suggest an ISO 4217 currency only when the primary locale carries an explicit,
 * unambiguous ISO 3166-1 alpha-2 region subtag. Language-only tags such as "en"
 * or "fr" return certain: false so onboarding prompts the user explicitly.
 */
export function suggestCurrencyFromLocale(
  locales: readonly string[] | string | undefined,
): CurrencySuggestion {
  const list = Array.isArray(locales)
    ? locales
    : typeof locales === "string"
      ? [locales]
      : [];
  const primary = list.find((entry) => entry.trim().length > 0);
  if (!primary) {
    return { currency: null, certain: false, region: null };
  }
  try {
    const parsed = new Intl.Locale(primary.trim());
    const region = parsed.region?.toUpperCase();
    if (!region || !/^[A-Z]{2}$/.test(region)) {
      return { currency: null, certain: false, region: null };
    }
    const currency = REGION_TO_CURRENCY[region] ?? null;
    if (!currency) {
      return { currency: null, certain: false, region };
    }
    return { currency, certain: true, region };
  } catch {
    return { currency: null, certain: false, region: null };
  }
}

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export const PERSONAL_GROUP_PREFIX = "personal_";

export function personalGroupId(uid: string): string {
  return `${PERSONAL_GROUP_PREFIX}${uid}`;
}

export function isPersonalGroupId(groupId: string | null | undefined): boolean {
  return typeof groupId === "string" && groupId.startsWith(PERSONAL_GROUP_PREFIX) && groupId.length > PERSONAL_GROUP_PREFIX.length;
}

export * from "./common/objects";
export * from "./ledger";
export * from "./ledger/integrity";
export * from "./recurrence";
export * from "./migration";
