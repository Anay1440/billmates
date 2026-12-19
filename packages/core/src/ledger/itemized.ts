import { splitEqually } from "../index";
import { allocateProportionally, assertUniqueParticipantIds } from "./splits";
import type {
  ComputedItemizedExpense,
  ItemizedExpenseInput,
  LedgerShare,
} from "../common/ledgerTypes";

function validateExplicitAdjustment(
  amountMinor: number,
  entries: readonly LedgerShare[] | undefined,
  label: string,
): Map<string, number> {
  if (amountMinor === 0) {
    return new Map();
  }
  if (!entries || entries.length === 0) {
    throw new RangeError(
      `Explicit ${label} allocation is required when itemized subtotals total zero.`,
    );
  }
  assertUniqueParticipantIds(entries, `${label} allocation`);
  let sum = 0;
  const map = new Map<string, number>();
  for (const e of entries) {
    if (!Number.isSafeInteger(e.shareMinor) || e.shareMinor < 0) {
      throw new RangeError(
        `${label} allocations must be non-negative integers.`,
      );
    }
    sum += e.shareMinor;
    map.set(e.personId, e.shareMinor);
  }
  if (sum !== amountMinor) {
    throw new RangeError(
      `Explicit ${label} allocation (${sum}) must sum to ${amountMinor}.`,
    );
  }
  return map;
}

/**
 * Compute itemized shares: split each item equally among its assigned people,
 * then distribute discount, tax, and tip proportionally to subtotals (or use
 * explicit allocations when the proportional basis is zero).
 */
export function computeItemizedExpenseShares(
  input: ItemizedExpenseInput,
): ComputedItemizedExpense {
  if (input.items.length === 0) {
    throw new RangeError("At least one item is required for an itemized bill.");
  }
  const discountMinor = input.discountMinor ?? 0;
  const taxMinor = input.taxMinor ?? 0;
  const tipMinor = input.tipMinor ?? 0;
  for (const [label, val] of [
    ["discountMinor", discountMinor],
    ["taxMinor", taxMinor],
    ["tipMinor", tipMinor],
  ] as const) {
    if (!Number.isSafeInteger(val) || val < 0) {
      throw new RangeError(`${label} must be a non-negative integer.`);
    }
  }

  const orderedIds: string[] = [];
  const seenIds = new Set<string>();
  const addOrdered = (id: string) => {
    if (!id) throw new RangeError("Participant IDs must be non-empty.");
    if (!seenIds.has(id)) {
      seenIds.add(id);
      orderedIds.push(id);
    }
  };
  for (const id of input.participantOrder ?? []) {
    addOrdered(id);
  }

  const subtotalByPerson = new Map<string, number>();
  let itemsSubtotalMinor = 0;

  for (const item of input.items) {
    if (!Number.isSafeInteger(item.amountMinor) || item.amountMinor < 0) {
      throw new RangeError("Item amounts must be non-negative integers.");
    }
    if (item.participantIds.length === 0) {
      throw new RangeError("Each item must be assigned to at least one person.");
    }
    const itemSeen = new Set<string>();
    for (const pid of item.participantIds) {
      if (!pid || itemSeen.has(pid)) {
        throw new RangeError("Duplicate participant in item assignment.");
      }
      itemSeen.add(pid);
      addOrdered(pid);
    }
    const parts = splitEqually(item.amountMinor, item.participantIds.length);
    for (let i = 0; i < item.participantIds.length; i += 1) {
      const pid = item.participantIds[i]!;
      subtotalByPerson.set(pid, (subtotalByPerson.get(pid) ?? 0) + parts[i]!);
    }
    itemsSubtotalMinor += item.amountMinor;
  }

  if (discountMinor > itemsSubtotalMinor) {
    throw new RangeError("Discount cannot exceed the sum of item subtotals.");
  }

  const totalMinor = itemsSubtotalMinor - discountMinor + taxMinor + tipMinor;
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) {
    throw new RangeError("Itemized total must be greater than zero.");
  }

  const subtotalWeights = orderedIds.map((id) => subtotalByPerson.get(id) ?? 0);

  let discountMap = new Map<string, number>();
  let taxMap = new Map<string, number>();
  let tipMap = new Map<string, number>();

  if (itemsSubtotalMinor > 0) {
    const discountAlloc = allocateProportionally(discountMinor, subtotalWeights);
    const taxAlloc = allocateProportionally(taxMinor, subtotalWeights);
    const tipAlloc = allocateProportionally(tipMinor, subtotalWeights);
    orderedIds.forEach((id, idx) => {
      discountMap.set(id, discountAlloc[idx]!);
      taxMap.set(id, taxAlloc[idx]!);
      tipMap.set(id, tipAlloc[idx]!);
    });
  } else {
    discountMap = validateExplicitAdjustment(
      discountMinor,
      input.adjustmentAllocations?.discount,
      "discount",
    );
    taxMap = validateExplicitAdjustment(
      taxMinor,
      input.adjustmentAllocations?.tax,
      "tax",
    );
    tipMap = validateExplicitAdjustment(
      tipMinor,
      input.adjustmentAllocations?.tip,
      "tip",
    );
    for (const map of [discountMap, taxMap, tipMap]) {
      for (const pid of map.keys()) {
        addOrdered(pid);
      }
    }
  }

  const shares: LedgerShare[] = orderedIds.map((personId) => {
    const sub = subtotalByPerson.get(personId) ?? 0;
    const disc = discountMap.get(personId) ?? 0;
    const tax = taxMap.get(personId) ?? 0;
    const tip = tipMap.get(personId) ?? 0;
    const shareMinor = sub - disc + tax + tip;
    if (shareMinor < 0) {
      throw new RangeError(`Computed negative share for ${personId}.`);
    }
    return { personId, shareMinor };
  });

  const subtotals: Record<string, number> = {};
  for (const id of orderedIds) {
    subtotals[id] = subtotalByPerson.get(id) ?? 0;
  }

  return {
    totalMinor,
    itemsSubtotalMinor,
    shares,
    subtotals,
  };
}
