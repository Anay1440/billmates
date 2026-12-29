import { getCurrencyDefinition } from "../index";
import { parseNonNegativeDecimalToMinorUnits } from "./parsing";

// Evaluate bounded decimal arithmetic as fractions, rounding half up once at the currency boundary.
export function calculateExpenseMinor(input: string, currency: string): number | null {
  const raw = input.trim().replaceAll("×", "*").replaceAll("÷", "/").replaceAll("−", "-");
  if (!raw || raw.length > 128) return null;
  if (!/[+*/()-]/.test(raw)) return parseNonNegativeDecimalToMinorUnits(raw, currency);
  const tokens = raw.match(/\d+(?:\.\d+)?|\.\d+|[^\s]/g) ?? [];
  let i = 0;
  type Fraction = [bigint, bigint];
  function atom(): Fraction {
    const token = tokens[i++];
    if (token === "(") {
      const pair = sum();
      if (tokens[i++] !== ")") throw Error();
      return pair;
    }
    if (!token || !/^(?:\d+|\d*\.\d+)$/.test(token)) throw Error();
    return [BigInt(token.replace(".", "")), 10n ** BigInt(token.split(".")[1]?.length ?? 0)];
  }
  function product(): Fraction {
    let [n, d] = atom();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const divide = tokens[i++] === "/";
      const [a, b] = atom();
      if (divide && a === 0n) throw Error();
      n *= divide ? b : a;
      d *= divide ? a : b;
    }
    return [n, d];
  }
  function sum(): Fraction {
    let [n, d] = product();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const subtract = tokens[i++] === "-";
      const [a, b] = product();
      n = n * b + (subtract ? -a : a) * d;
      d *= b;
    }
    return [n, d];
  }
  try {
    let [n, d] = sum();
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    if (i !== tokens.length || n < 0n) return null;
    const scale = 10n ** BigInt(getCurrencyDefinition(currency)?.minorUnits ?? 2);
    const minor = Number((n * scale + d / 2n) / d);
    return Number.isSafeInteger(minor) ? minor : null;
  } catch {
    return null;
  }
}

export function lineTotalMinor(unit: string, quantity: string, currency: string) {
  const price = calculateExpenseMinor(unit, currency);
  if (price === null || !/^[1-9]\d{0,5}$/.test(quantity)) return null;
  const total = price * Number(quantity);
  return Number.isSafeInteger(total) ? total : null;
}

export function adjustmentMinor(input: string, subtotal: number, currency: string) {
  if (!input.endsWith("%")) return calculateExpenseMinor(input || "0", currency);
  return percentageOfSubtotal(input, subtotal);
}
export function percentageOfSubtotal(input: string, subtotal: number) {
  if (!input.endsWith("%")) return null;
  const rate = input.slice(0, -1);
  if (!/^\d{1,3}(?:\.\d{1,4})?$/.test(rate) || Number(rate) > 100 || !Number.isSafeInteger(subtotal))
    return null;
  const scaled = BigInt(Math.round(Number(rate) * 10000));
  return Number((BigInt(subtotal) * scaled + 500000n) / 1000000n);
}
