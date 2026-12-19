import { splitEqually } from "../index";
import type { LedgerShare } from "../common/ledgerTypes";

const WEIGHT_SCALE = 1_000_000;

/** Deterministically split totalMinor equally across unique participantIds in input order. */
export function computeEqualExpenseShares(
  totalMinor: number,
  participantIds: readonly string[],
): LedgerShare[] {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) {
    throw new RangeError("Total must be a positive integer in minor units.");
  }
  if (participantIds.length === 0) {
    throw new RangeError("At least one participant is required.");
  }
  const seen = new Set<string>();
  for (const personId of participantIds) {
    if (!personId || seen.has(personId)) {
      throw new RangeError("Participant IDs must be non-empty and unique.");
    }
    seen.add(personId);
  }
  const amounts = splitEqually(totalMinor, participantIds.length);
  return participantIds.map((personId, idx) => ({
    personId,
    shareMinor: amounts[idx]!,
  }));
}

/**
 * Allocate an integer minor-unit total proportionally to non-negative weights
 * using a deterministic largest-remainder rule (ties broken by input order).
 */
export function allocateProportionally(
  totalMinor: number,
  weights: readonly number[],
): number[] {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 0) {
    throw new RangeError("Total must be a non-negative integer in minor units.");
  }
  if (weights.length === 0) {
    throw new RangeError("At least one weight is required.");
  }
  const scaled = weights.map((w) => {
    if (typeof w !== "number" || !Number.isFinite(w) || w < 0) {
      throw new RangeError("All weights must be finite non-negative numbers.");
    }
    return BigInt(Math.round(w * WEIGHT_SCALE));
  });
  const totalWeight = scaled.reduce((acc, v) => acc + v, 0n);
  if (totalWeight <= 0n) {
    throw new RangeError("Total weight must be greater than zero.");
  }
  if (totalMinor === 0) {
    return weights.map(() => 0);
  }

  const totalBig = BigInt(totalMinor);
  const floors = new Array<number>(weights.length);
  const remainders: Array<{ idx: number; rem: bigint }> = [];
  let allocated = 0;

  for (let i = 0; i < scaled.length; i += 1) {
    const numerator = totalBig * scaled[i]!;
    const floorVal = Number(numerator / totalWeight);
    const rem = numerator % totalWeight;
    floors[i] = floorVal;
    allocated += floorVal;
    remainders.push({ idx: i, rem });
  }

  const leftover = totalMinor - allocated;
  remainders.sort((a, b) => {
    if (b.rem > a.rem) return 1;
    if (b.rem < a.rem) return -1;
    return a.idx - b.idx;
  });

  for (let i = 0; i < leftover; i += 1) {
    const target = remainders[i]!;
    floors[target.idx] = (floors[target.idx] ?? 0) + 1;
  }

  return floors;
}

export function assertUniqueParticipantIds(
  entries: ReadonlyArray<{ readonly personId: string }>,
  label: string,
): void {
  if (entries.length === 0) {
    throw new RangeError(`At least one participant is required in ${label}.`);
  }
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry.personId || seen.has(entry.personId)) {
      throw new RangeError(
        `Participant IDs in ${label} must be non-empty and unique.`,
      );
    }
    seen.add(entry.personId);
  }
}

/** Validate and return exact minor-unit shares summing to totalMinor. */
export function computeExactExpenseShares(
  totalMinor: number,
  entries: ReadonlyArray<{ readonly personId: string; readonly shareMinor: number }>,
): LedgerShare[] {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) {
    throw new RangeError("Total must be a positive integer in minor units.");
  }
  assertUniqueParticipantIds(entries, "exact shares");
  let sum = 0;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.shareMinor) || entry.shareMinor < 0) {
      throw new RangeError("Exact shares must be non-negative integers.");
    }
    sum += entry.shareMinor;
  }
  if (sum !== totalMinor) {
    throw new RangeError(
      `Exact shares (${sum}) must sum to total (${totalMinor}).`,
    );
  }
  return entries.map((e) => ({
    personId: e.personId,
    shareMinor: e.shareMinor,
  }));
}

/** Compute shares from percentages totaling 100% (within exact 4-decimal precision). */
export function computePercentageExpenseShares(
  totalMinor: number,
  entries: ReadonlyArray<{ readonly personId: string; readonly percent: number }>,
): LedgerShare[] {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) {
    throw new RangeError("Total must be a positive integer in minor units.");
  }
  assertUniqueParticipantIds(entries, "percentage shares");
  let scaledSum = 0;
  const weights: number[] = [];
  for (const entry of entries) {
    if (
      typeof entry.percent !== "number" ||
      !Number.isFinite(entry.percent) ||
      entry.percent < 0 ||
      entry.percent > 100
    ) {
      throw new RangeError("Percentages must be between 0 and 100.");
    }
    const scaled = Math.round(entry.percent * 10_000);
    if (scaled / 10_000 !== entry.percent) {
      throw new RangeError("Percentages support up to four decimal places.");
    }
    scaledSum += scaled;
    weights.push(entry.percent);
  }
  if (scaledSum !== 1_000_000) {
    throw new RangeError("Percentages must total 100%.");
  }
  const allocated = allocateProportionally(totalMinor, weights);
  return entries.map((e, idx) => ({
    personId: e.personId,
    shareMinor: allocated[idx]!,
  }));
}

/** Compute shares from weighted shares (e.g. 2:1:1), rejecting zero total weight. */
export function computeWeightedExpenseShares(
  totalMinor: number,
  entries: ReadonlyArray<{ readonly personId: string; readonly weight: number }>,
): LedgerShare[] {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) {
    throw new RangeError("Total must be a positive integer in minor units.");
  }
  assertUniqueParticipantIds(entries, "weighted shares");
  let totalWeight = 0;
  for (const entry of entries) {
    if (
      typeof entry.weight !== "number" ||
      !Number.isFinite(entry.weight) ||
      entry.weight < 0
    ) {
      throw new RangeError("Share weights must be non-negative finite numbers.");
    }
    totalWeight += entry.weight;
  }
  if (totalWeight <= 0) {
    throw new RangeError("Total weight must be greater than zero.");
  }
  const allocated = allocateProportionally(
    totalMinor,
    entries.map((e) => e.weight),
  );
  return entries.map((e, idx) => ({
    personId: e.personId,
    shareMinor: allocated[idx]!,
  }));
}
