import type {
  ComputedLedgerDeltas,
  LedgerContribution,
  LedgerShare,
  NetBalanceDelta,
  PairBalanceDelta,
  SimplifiedDebt,
} from "../common/ledgerTypes";

export function canonicalPairKey(
  personA: string,
  personB: string,
): { pairKey: string; personLow: string; personHigh: string } {
  if (personA === personB) {
    throw new RangeError(
      "Cannot form a canonical pair with identical person IDs.",
    );
  }
  const [personLow, personHigh] =
    personA < personB ? [personA, personB] : [personB, personA];
  return {
    pairKey: `${personLow}__${personHigh}`,
    personLow,
    personHigh,
  };
}

function assertUniqueNonNegativeAmounts(
  entries: readonly { personId: string; amount: number }[],
  label: string,
): number {
  const seen = new Set<string>();
  let total = 0;
  for (const entry of entries) {
    if (!entry.personId) {
      throw new RangeError(`${label} entries must include a personId.`);
    }
    if (seen.has(entry.personId)) {
      throw new RangeError(`Duplicate personId in ${label}: ${entry.personId}`);
    }
    if (!Number.isSafeInteger(entry.amount) || entry.amount < 0) {
      throw new RangeError(`${label} amounts must be non-negative integers.`);
    }
    seen.add(entry.personId);
    total += entry.amount;
  }
  return total;
}

/**
 * Validate independent contribution and share sums, then compute zero-sum
 * net balance deltas and deterministic bilateral pair deltas.
 */
export function validateAndComputeLedgerDeltas(input: {
  readonly totalMinor: number;
  readonly contributions: readonly LedgerContribution[];
  readonly shares: readonly LedgerShare[];
}): ComputedLedgerDeltas {
  const { totalMinor, contributions, shares } = input;
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) {
    throw new RangeError("Total must be a positive integer in minor units.");
  }
  const paidSum = assertUniqueNonNegativeAmounts(
    contributions.map((c) => ({ personId: c.personId, amount: c.paidMinor })),
    "contributions",
  );
  if (paidSum !== totalMinor) {
    throw new RangeError(
      `Contributions (${paidSum}) must independently sum to total (${totalMinor}).`,
    );
  }
  const shareSum = assertUniqueNonNegativeAmounts(
    shares.map((s) => ({ personId: s.personId, amount: s.shareMinor })),
    "shares",
  );
  if (shareSum !== totalMinor) {
    throw new RangeError(
      `Shares (${shareSum}) must independently sum to total (${totalMinor}).`,
    );
  }

  const orderedIds: string[] = [];
  const netByPerson = new Map<string, number>();
  const touch = (personId: string) => {
    if (!netByPerson.has(personId)) {
      netByPerson.set(personId, 0);
      orderedIds.push(personId);
    }
  };

  for (const c of contributions) {
    touch(c.personId);
    netByPerson.set(c.personId, (netByPerson.get(c.personId) ?? 0) + c.paidMinor);
  }
  for (const s of shares) {
    touch(s.personId);
    netByPerson.set(s.personId, (netByPerson.get(s.personId) ?? 0) - s.shareMinor);
  }

  let netSum = 0;
  const netDeltas: NetBalanceDelta[] = [];
  const creditors: Array<{ personId: string; remaining: number }> = [];
  const debtors: Array<{ personId: string; remaining: number }> = [];

  for (const personId of orderedIds) {
    const deltaMinor = netByPerson.get(personId) ?? 0;
    netSum += deltaMinor;
    if (deltaMinor !== 0) {
      netDeltas.push({ personId, deltaMinor });
      if (deltaMinor > 0) {
        creditors.push({ personId, remaining: deltaMinor });
      } else {
        debtors.push({ personId, remaining: -deltaMinor });
      }
    }
  }

  if (netSum !== 0) {
    throw new Error(`Ledger invariant violated: net deltas sum to ${netSum}`);
  }

  // Match debtors to creditors in stable participant order.
  const pairDeltas: PairBalanceDelta[] = [];
  let cIdx = 0;
  let dIdx = 0;
  while (cIdx < creditors.length && dIdx < debtors.length) {
    const creditor = creditors[cIdx]!;
    const debtor = debtors[dIdx]!;
    const transfer = Math.min(creditor.remaining, debtor.remaining);
    if (transfer > 0) {
      const { pairKey, personLow, personHigh } = canonicalPairKey(
        creditor.personId,
        debtor.personId,
      );
      const signed = creditor.personId === personLow ? transfer : -transfer;
      pairDeltas.push({
        pairKey,
        personLow,
        personHigh,
        deltaMinor: signed,
      });
      creditor.remaining -= transfer;
      debtor.remaining -= transfer;
    }
    if (creditor.remaining === 0) cIdx += 1;
    if (debtor.remaining === 0) dIdx += 1;
  }

  return { netDeltas, pairDeltas };
}

/**
 * Derive simplified settlement transfers from zero-sum net balances.
 * Does not alter underlying balances or history.
 */
export function simplifyBalances(
  balances: ReadonlyArray<{ readonly personId: string; readonly netMinor: number }>,
): SimplifiedDebt[] {
  const creditors = balances
    .filter((b) => b.netMinor > 0)
    .map((b) => ({ personId: b.personId, remaining: b.netMinor }))
    .sort((a, b) => b.remaining - a.remaining || a.personId.localeCompare(b.personId));
  const debtors = balances
    .filter((b) => b.netMinor < 0)
    .map((b) => ({ personId: b.personId, remaining: -b.netMinor }))
    .sort((a, b) => b.remaining - a.remaining || a.personId.localeCompare(b.personId));

  const transfers: SimplifiedDebt[] = [];
  let cIdx = 0;
  let dIdx = 0;
  while (cIdx < creditors.length && dIdx < debtors.length) {
    const creditor = creditors[cIdx]!;
    const debtor = debtors[dIdx]!;
    const amountMinor = Math.min(creditor.remaining, debtor.remaining);
    if (amountMinor > 0) {
      transfers.push({
        fromPersonId: debtor.personId,
        toPersonId: creditor.personId,
        amountMinor,
      });
      creditor.remaining -= amountMinor;
      debtor.remaining -= amountMinor;
    }
    if (creditor.remaining === 0) cIdx += 1;
    if (debtor.remaining === 0) dIdx += 1;
  }
  return transfers;
}

/**
 * Compute incremental net and bilateral pair balance deltas when transitioning
 * an expense from `previous` (null on create) to `next` (null on soft delete).
 */
export function computeLedgerTransitionDeltas(
  previous: ComputedLedgerDeltas | null,
  next: ComputedLedgerDeltas | null,
): ComputedLedgerDeltas {
  const netByPerson = new Map<string, number>();
  for (const d of previous?.netDeltas ?? []) {
    netByPerson.set(d.personId, (netByPerson.get(d.personId) ?? 0) - d.deltaMinor);
  }
  for (const d of next?.netDeltas ?? []) {
    netByPerson.set(d.personId, (netByPerson.get(d.personId) ?? 0) + d.deltaMinor);
  }

  const netDeltas: NetBalanceDelta[] = [];
  for (const [personId, deltaMinor] of netByPerson.entries()) {
    if (deltaMinor !== 0) {
      netDeltas.push({ personId, deltaMinor });
    }
  }

  const pairMap = new Map<
    string,
    { personLow: string; personHigh: string; deltaMinor: number }
  >();
  for (const p of previous?.pairDeltas ?? []) {
    pairMap.set(p.pairKey, {
      personLow: p.personLow,
      personHigh: p.personHigh,
      deltaMinor: (pairMap.get(p.pairKey)?.deltaMinor ?? 0) - p.deltaMinor,
    });
  }
  for (const p of next?.pairDeltas ?? []) {
    pairMap.set(p.pairKey, {
      personLow: p.personLow,
      personHigh: p.personHigh,
      deltaMinor: (pairMap.get(p.pairKey)?.deltaMinor ?? 0) + p.deltaMinor,
    });
  }

  const pairDeltas: PairBalanceDelta[] = [];
  for (const [pairKey, entry] of pairMap.entries()) {
    if (entry.deltaMinor !== 0) {
      pairDeltas.push({
        pairKey,
        personLow: entry.personLow,
        personHigh: entry.personHigh,
        deltaMinor: entry.deltaMinor,
      });
    }
  }

  return { netDeltas, pairDeltas };
}

/**
 * Compute zero-sum net and bilateral pair deltas for a repayment from
 * `fromPersonId` to `toPersonId`.
 */
export function computeSettlementDeltas(input: {
  readonly fromPersonId: string;
  readonly toPersonId: string;
  readonly amountMinor: number;
}): ComputedLedgerDeltas {
  const { fromPersonId, toPersonId, amountMinor } = input;
  if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) {
    throw new RangeError("Settlement requires two distinct participants.");
  }
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1) {
    throw new RangeError(
      "Settlement amount must be a positive integer in minor units.",
    );
  }

  const { pairKey, personLow, personHigh } = canonicalPairKey(
    fromPersonId,
    toPersonId,
  );
  const signedPairDelta =
    fromPersonId === personLow ? amountMinor : -amountMinor;

  return {
    netDeltas: [
      { personId: fromPersonId, deltaMinor: amountMinor },
      { personId: toPersonId, deltaMinor: -amountMinor },
    ],
    pairDeltas: [
      {
        pairKey,
        personLow,
        personHigh,
        deltaMinor: signedPairDelta,
      },
    ],
  };
}
