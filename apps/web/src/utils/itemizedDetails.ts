import { splitEqually } from "@billmates/core";
import type { ExpenseRecord } from "@billmates/schemas";

export interface ItemizedViewItem {
  readonly description: string;
  readonly amountMinor: number;
  readonly allocations: readonly {
    readonly personId: string;
    readonly shareMinor: number;
  }[];
}

export interface ItemizedViewDetails {
  readonly items: readonly ItemizedViewItem[];
  readonly itemsSubtotalMinor: number;
  readonly discountMinor: number;
  readonly taxMinor: number;
  readonly tipMinor: number;
  readonly subtotals: Readonly<Record<string, number>>;
}

function asNonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/**
 * Safely extract and compute per-item allocations from a persisted itemized
 * expense's `splitDetails` using `@billmates/core`'s `splitEqually`.
 */
export function parseItemizedSplitDetails(expense: ExpenseRecord): ItemizedViewDetails | null {
  if (expense.splitMethod !== "itemized") return null;
  const details = expense.splitDetails;
  if (!details || !Array.isArray(details.items) || details.items.length === 0) return null;

  const items: ItemizedViewItem[] = [];
  const computedSubtotals: Record<string, number> = {};
  let itemsSubtotalMinor = 0;

  details.items.forEach((raw, idx) => {
    if (!raw || typeof raw !== "object") return;
    const row = raw as {
      description?: unknown;
      amountMinor?: unknown;
      participantIds?: unknown;
    };
    const amountMinor = asNonNegativeInt(row.amountMinor);
    const participantIds = Array.isArray(row.participantIds)
      ? row.participantIds.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];
    const description =
      typeof row.description === "string" && row.description.trim().length > 0
        ? row.description.trim()
        : `Item ${idx + 1}`;

    const parts = participantIds.length > 0 ? splitEqually(amountMinor, participantIds.length) : [];
    const allocations = participantIds.map((personId, pIdx) => {
      const shareMinor = parts[pIdx] ?? 0;
      computedSubtotals[personId] = (computedSubtotals[personId] ?? 0) + shareMinor;
      return { personId, shareMinor };
    });

    itemsSubtotalMinor += amountMinor;
    items.push({ description, amountMinor, allocations });
  });

  if (items.length === 0) return null;

  const storedSubtotals: Record<string, number> = {};
  if (details.subtotals && typeof details.subtotals === "object" && !Array.isArray(details.subtotals)) {
    for (const [personId, value] of Object.entries(details.subtotals as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
        storedSubtotals[personId] = value;
      }
    }
  }

  return {
    items,
    itemsSubtotalMinor,
    discountMinor: asNonNegativeInt(details.discountMinor),
    taxMinor: asNonNegativeInt(details.taxMinor),
    tipMinor: asNonNegativeInt(details.tipMinor),
    subtotals: Object.keys(storedSubtotals).length > 0 ? storedSubtotals : computedSubtotals,
  };
}
