import { getCurrencyDefinition } from "../index";
import { parseCsv } from "./csv";

export function formatMinorUnitsAsDecimal(
  minorUnits: number,
  currencyCode: string,
): string {
  const def = getCurrencyDefinition(currencyCode);
  const decimals = def?.minorUnits ?? 2;
  const sign = minorUnits < 0 ? "-" : "";
  const abs = Math.abs(minorUnits);
  if (decimals === 0) return `${sign}${abs}`;
  const divisor = 10 ** decimals;
  const whole = Math.floor(abs / divisor);
  const frac = String(abs % divisor).padStart(decimals, "0");
  return `${sign}${whole}.${frac}`;
}

/**
 * Parse a signed decimal amount using the currency's exact minor-unit precision.
 * Supports currency symbols/codes, thousands separators, leading plus and
 * accounting parentheses. Extra fractional digits beyond currency precision are rejected.
 */
export function parseSignedDecimalToMinorUnits(
  rawInput: string | number,
  currencyCode: string,
): number | null {
  const def = getCurrencyDefinition(currencyCode);
  const decimals = def?.minorUnits ?? 2;
  let raw = typeof rawInput === "number" ? String(rawInput) : rawInput;
  raw = raw.replace(/\u00a0/g, " ").trim();
  if (!raw) return null;

  if (!def) return null;
  const accounting = raw.startsWith("(") && raw.endsWith(")");
  if (accounting) raw = raw.slice(1, -1).trim();
  const leading = raw.match(/^[+\-\u2212]/)?.[0];
  if (leading) raw = raw.slice(1).trim();

  const markers: string[] = [def.code, def.symbol];
  if (def.symbol.endsWith("$")) markers.push("$");
  const prefix = markers.find((m) => raw.toUpperCase().startsWith(m));
  const suffix = markers.find((m) => raw.toUpperCase().endsWith(m));
  if (prefix) raw = raw.slice(prefix.length).trim();
  else if (suffix) raw = raw.slice(0, -suffix.length).trim();

  const inner = raw.match(/^[+\-\u2212]/)?.[0];
  if (inner) raw = raw.slice(1).trim();
  if ((leading && inner) || (accounting && (leading || inner))) return null;
  const sign = leading ?? inner;
  const negative = accounting || (sign !== undefined && sign !== "+");

  if (raw.includes(",")) {
    const whole = raw.split(".")[0]!;
    const grouped = /^\d{1,3}(?:,\d{3})+$/;
    const indian = /^\d{1,2}(?:,\d{2})+,\d{3}$/;
    if (!grouped.test(whole) && !(def.code === "INR" && indian.test(whole)))
      return null;
    raw = whole.replace(/,/g, "") + raw.slice(whole.length);
  }

  const pattern =
    decimals === 0
      ? /^(?:\d+)(?:\.0+)?$/
      : new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`);
  if (!pattern.test(raw)) return null;

  const [wholePart = "0", fracPart = ""] = raw.split(".");
  const padded = fracPart.padEnd(decimals, "0");
  const combined = Number(wholePart) * 10 ** decimals + Number(padded || "0");
  if (!Number.isSafeInteger(combined)) return null;
  return negative ? -combined : combined;
}

export function parseImportDate(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  const isoMatch = value.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/,
  );
  if (isoMatch) {
    return validDateParts(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  const slashYmd = value.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (slashYmd) {
    return validDateParts(
      Number(slashYmd[1]),
      Number(slashYmd[2]),
      Number(slashYmd[3]),
    );
  }

  const mdyOrDmy = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (mdyOrDmy) {
    const first = Number(mdyOrDmy[1]);
    const second = Number(mdyOrDmy[2]);
    const year = Number(mdyOrDmy[3]);
    // Splitwise exports commonly use M/D/YYYY; fall back to D/M/YYYY when unambiguous.
    if (first > 12 && second <= 12) {
      return validDateParts(year, second, first);
    }
    return validDateParts(year, first, second);
  }

  return null;
}

function validDateParts(
  year: number,
  month: number,
  day: number,
): string | null {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatIsoDateOnly(value: string): string | null {
  return parseImportDate(value);
}

// --- Stable row fingerprints and import format detection ---------------------------

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

function fnv1a(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function computeRowFingerprint(value: unknown): string {
  const text = stableStringify(value);
  const a = fnv1a(text, 0x811c9dc5).toString(16).padStart(8, "0");
  const b = fnv1a(text, 0x9e3779b9).toString(16).padStart(8, "0");
  return `${a}${b}`;
}

export function detectImportFormat(
  content: string,
): "billmates_json" | "billmates_csv" | "splitwise_csv" | null {
  const trimmed = content.replace(/^\uFEFF/, "").trimStart();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (
        parsed &&
        parsed.format === "billmates-export" &&
        parsed.version === 1
      ) {
        return "billmates_json";
      }
    } catch {
      return null;
    }
    return null;
  }
  const parsedCsv = parseCsv(content);
  const lower = parsedCsv.headers.map((h) => h.toLowerCase());
  if (
    lower.includes("billmatescsvversion") ||
    (lower.includes("recordtype") && lower.includes("sourceid"))
  ) {
    return "billmates_csv";
  }
  const hasDate = lower.includes("date");
  const hasDescription = lower.some((h) =>
    ["description", "details", "note"].includes(h),
  );
  const hasCost = lower.some((h) => ["cost", "amount", "total"].includes(h));
  if (hasDate && (hasDescription || hasCost)) return "splitwise_csv";
  return null;
}

// --- BillMates CSV format ----------------------------------------------------------
