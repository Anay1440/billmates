import { getCurrencyDefinition } from "../index";

/**
 * Parse a decimal amount string (e.g. "900", "12.5", "100.00") into integer minor units
 * using the currency's minor-unit precision without floating-point rounding drift.
 * Allows zero ("0").
 */
export function parseNonNegativeDecimalToMinorUnits(
  rawInput: string | number,
  currencyCode: string,
): number | null {
  const def = getCurrencyDefinition(currencyCode);
  const decimals = def?.minorUnits ?? 2;
  const raw = typeof rawInput === "number" ? String(rawInput) : rawInput.trim();
  if (!raw) return null;

  const pattern =
    decimals === 0 ? /^\d+$/ : new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`);
  if (!pattern.test(raw)) return null;

  const [wholePart = "0", fracPart = ""] = raw.split(".");
  const paddedFrac = fracPart.padEnd(decimals, "0");
  const combined =
    Number(wholePart) * 10 ** decimals + Number(paddedFrac || "0");
  if (!Number.isSafeInteger(combined) || combined < 0) return null;
  return combined;
}

/**
 * Parse a positive decimal amount string (e.g. "900", "12.5", "100.00") into integer minor units
 * using the currency's minor-unit precision without floating-point rounding drift.
 */
export function parseDecimalToMinorUnits(
  rawInput: string | number,
  currencyCode: string,
): number | null {
  const combined = parseNonNegativeDecimalToMinorUnits(rawInput, currencyCode);
  if (combined === null || combined <= 0) return null;
  return combined;
}
