import { getCurrencyDefinition } from "@billmates/core";
import { type AttachmentContentType, type SplitMethod } from "@billmates/schemas";

export const MULTI_PAYER_VALUE = "__multi__";

export const SPLIT_METHOD_OPTIONS: ReadonlyArray<{
  readonly id: SplitMethod;
  readonly label: string;
}> = [
  { id: "equal", label: "Equal" },
  { id: "exact", label: "Exact" },
  { id: "percentage", label: "Percentage" },
  { id: "shares", label: "Shares" },
  { id: "itemized", label: "Itemized" },
];

export function getSplitMethodLabel(method: SplitMethod): string {
  return (
    SPLIT_METHOD_OPTIONS.find((option) => option.id === method)?.label ??
    method.charAt(0).toUpperCase() + method.slice(1)
  );
}

export interface SheetPerson {
  readonly personId: string;
  readonly uid: string | null;
  readonly displayName: string;
  readonly status: "active" | "former";
}

export interface DraftItem {
  readonly key: string;
  readonly description: string;
  readonly amount: string;
  readonly participantIds: string[];
}

export interface SelectedReceiptFile {
  readonly uploadId: string;
  readonly fileName: string;
  readonly contentType: AttachmentContentType;
  readonly blob: Blob;
}

export function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = String((err as { code?: unknown }).code ?? "");
    return code.includes("unavailable") || code.includes("network") || code.includes("deadline-exceeded");
  }
  return false;
}

export function formatMinorInput(minor: number, currency: string): string {
  const decimals = getCurrencyDefinition(currency)?.minorUnits ?? 2;
  if (decimals === 0) return String(minor);
  const str = (minor / 10 ** decimals).toFixed(decimals);
  return str.replace(/\.00$/, "");
}
