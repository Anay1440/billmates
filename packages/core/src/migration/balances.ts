import {
  canonicalPairKey,
  type ComputedLedgerDeltas,
  type NetBalanceDelta,
  type PairBalanceDelta,
} from "../ledger";

export interface ImportedNetAllocationLike {
  readonly personId: string;
  readonly netMinor: number;
}

/**
 * Convert signed net allocations that reconcile to zero into ledger deltas.
 * Inferred bilateral pair deltas match creditors to debtors in stable input order.
 */
export function computeImportedNetDeltas(
  allocations: readonly ImportedNetAllocationLike[],
): ComputedLedgerDeltas {
  if (allocations.length < 2) {
    throw new RangeError(
      "Imported net entries require at least two participants.",
    );
  }
  const seen = new Set<string>();
  let netSum = 0;
  const netDeltas: NetBalanceDelta[] = [];
  const creditors: Array<{ personId: string; remaining: number }> = [];
  const debtors: Array<{ personId: string; remaining: number }> = [];

  for (const allocation of allocations) {
    if (!allocation.personId || seen.has(allocation.personId)) {
      throw new RangeError(
        "Imported net allocations require unique non-empty person IDs.",
      );
    }
    seen.add(allocation.personId);
    if (!Number.isSafeInteger(allocation.netMinor)) {
      throw new RangeError("Imported net allocations must be integers.");
    }
    netSum += allocation.netMinor;
    if (allocation.netMinor === 0) continue;
    netDeltas.push({
      personId: allocation.personId,
      deltaMinor: allocation.netMinor,
    });
    if (allocation.netMinor > 0) {
      creditors.push({
        personId: allocation.personId,
        remaining: allocation.netMinor,
      });
    } else {
      debtors.push({
        personId: allocation.personId,
        remaining: -allocation.netMinor,
      });
    }
  }

  if (netSum !== 0) {
    throw new RangeError(
      `Imported net allocations must sum to zero; received ${netSum}.`,
    );
  }
  if (creditors.length === 0 || debtors.length === 0) {
    throw new RangeError(
      "Imported net allocations must include at least one creditor and one debtor.",
    );
  }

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

export interface ProjectedBalanceInputRow {
  readonly status: "ready" | "held" | "invalid" | "skipped";
  readonly kind:
    "expense" | "repayment" | "imported_net" | "summary" | "held" | "invalid";
  readonly currency: string | null;
  readonly amountMinor: number | null;
  readonly participants?: readonly {
    personId: string;
    displayName: string;
    paidMinor: number;
    shareMinor: number;
  }[];
  readonly netAllocations?: readonly {
    personId: string;
    displayName: string;
    netMinor: number;
  }[];
  readonly repayment?: {
    fromPersonId: string;
    toPersonId: string;
    amountMinor: number;
  } | null;
}

export function computeProjectedImportBalances(
  rows: readonly ProjectedBalanceInputRow[],
  people: readonly { personId: string; displayName: string }[] = [],
): {
  projectedBalances: Array<{
    currency: string;
    personId: string;
    displayName: string;
    netMinor: number;
  }>;
  totalsByCurrency: Array<{
    currency: string;
    expenseTotalMinor: number;
    netMinor: number;
  }>;
} {
  const nameById = new Map(people.map((p) => [p.personId, p.displayName]));
  const balances = new Map<
    string,
    {
      currency: string;
      personId: string;
      displayName: string;
      netMinor: number;
    }
  >();
  const totals = new Map<
    string,
    { currency: string; expenseTotalMinor: number; positiveNetMinor: number }
  >();
  const addNet = (
    currency: string,
    personId: string,
    displayName: string | undefined,
    deltaMinor: number,
  ) => {
    if (deltaMinor === 0) return;
    const key = `${currency}:${personId}`;
    const existing = balances.get(key) ?? {
      currency,
      personId,
      displayName: nameById.get(personId) ?? displayName ?? personId,
      netMinor: 0,
    };
    existing.netMinor += deltaMinor;
    if (displayName && existing.displayName === personId) {
      existing.displayName = displayName;
    }
    balances.set(key, existing);
  };

  for (const row of rows) {
    if (row.status !== "ready" || !row.currency) continue;
    const totalsEntry = totals.get(row.currency) ?? {
      currency: row.currency,
      expenseTotalMinor: 0,
      positiveNetMinor: 0,
    };
    if (row.kind === "expense") {
      totalsEntry.expenseTotalMinor += row.amountMinor ?? 0;
      const participants = row.participants ?? [];
      // Ensure every participant is represented in projected balances even if zero.
      for (const p of participants) {
        const key = `${row.currency}:${p.personId}`;
        if (!balances.has(key)) {
          balances.set(key, {
            currency: row.currency,
            personId: p.personId,
            displayName: nameById.get(p.personId) ?? p.displayName,
            netMinor: 0,
          });
        }
        addNet(
          row.currency,
          p.personId,
          p.displayName,
          p.paidMinor - p.shareMinor,
        );
      }
    } else if (row.kind === "imported_net") {
      totalsEntry.expenseTotalMinor += row.amountMinor ?? 0;
      for (const allocation of row.netAllocations ?? []) {
        addNet(
          row.currency,
          allocation.personId,
          allocation.displayName,
          allocation.netMinor,
        );
      }
    } else if (row.kind === "repayment" && row.repayment) {
      addNet(
        row.currency,
        row.repayment.fromPersonId,
        undefined,
        row.repayment.amountMinor,
      );
      addNet(
        row.currency,
        row.repayment.toPersonId,
        undefined,
        -row.repayment.amountMinor,
      );
    }
    totals.set(row.currency, totalsEntry);
  }

  const projectedBalances = Array.from(balances.values()).sort(
    (a, b) =>
      a.currency.localeCompare(b.currency) ||
      a.displayName.localeCompare(b.displayName) ||
      a.personId.localeCompare(b.personId),
  );
  for (const balance of projectedBalances) {
    if (balance.netMinor > 0) {
      const totalsEntry = totals.get(balance.currency);
      if (totalsEntry) totalsEntry.positiveNetMinor += balance.netMinor;
    }
  }
  const totalsByCurrency = Array.from(totals.values())
    .map((entry) => ({
      currency: entry.currency,
      expenseTotalMinor: entry.expenseTotalMinor,
      netMinor: entry.positiveNetMinor,
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
  return { projectedBalances, totalsByCurrency };
}

// --- Informational exchange-rate estimates ----------------------------------------
