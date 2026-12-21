import type { ComputedLedgerDeltas } from "../common/ledgerTypes";
import { canonicalPairKey, computeSettlementDeltas, validateAndComputeLedgerDeltas } from "./balances";

type Amounts = Map<string, bigint>;
function add(map: Amounts, key: string, value: number) {
  if (!Number.isSafeInteger(value)) throw new RangeError("Unsafe ledger amount");
  const total = (map.get(key) ?? 0n) + BigInt(value);
  if (total === 0n) map.delete(key);
  else map.set(key, total);
}

function checkPair(low: string, high: string) {
  if (!low || !high || low >= high) throw new RangeError("Invalid pair order");
  return canonicalPairKey(low, high).pairKey;
}

export function assertBalancedDeltas({ netDeltas, pairDeltas }: ComputedLedgerDeltas) {
  const remaining = new Map<string, bigint>();
  const people = new Set<string>();
  const pairs = new Set<string>();
  for (const { personId, deltaMinor } of netDeltas) {
    if (!personId || people.has(personId)) throw new RangeError("Invalid net key");
    people.add(personId);
    add(remaining, personId, deltaMinor);
  }
  for (const { personLow, personHigh, deltaMinor, pairKey } of pairDeltas) {
    if (checkPair(personLow, personHigh) !== pairKey || pairs.has(pairKey))
      throw new RangeError("Invalid pair key");
    pairs.add(pairKey);
    add(remaining, personLow, -deltaMinor);
    add(remaining, personHigh, deltaMinor);
  }
  if (remaining.size) throw new RangeError("Net and pair deltas disagree");
}

type Expense = {
  currency: string;
  totalMinor: number;
  splitMethod: string;
  participants: { personId: string; paidMinor: number; shareMinor: number }[];
  pairAllocations: ComputedLedgerDeltas["pairDeltas"];
  importedNet?: { netAllocations: { personId: string; netMinor: number }[] };
};

// Store residuals only. Keep currencies and identities separate, including
// people with zero net and outstanding bilateral debts.
export function ledgerAudit(deep: boolean, standalonePair?: string) {
  const projection = new Map<string, bigint>();
  const nets = new Map<string, bigint>();
  const pairs = new Map<string, bigint>();
  const key = (...parts: string[]) => JSON.stringify(parts);
  function expected(currency: string, deltas: ComputedLedgerDeltas) {
    assertBalancedDeltas(deltas);
    if (standalonePair) {
      // Multi-party standalone expenses project only the selected edge into
      // this pair's two net documents.
      for (const p of deltas.pairDeltas) {
        if (p.pairKey !== standalonePair) continue;
        add(nets, key(currency, p.personLow), p.deltaMinor);
        add(nets, key(currency, p.personHigh), -p.deltaMinor);
        add(pairs, key(currency, p.personLow, p.personHigh), p.deltaMinor);
      }
      return;
    }
    for (const n of deltas.netDeltas) add(nets, key(currency, n.personId), n.deltaMinor);
    for (const p of deltas.pairDeltas) add(pairs, key(currency, p.personLow, p.personHigh), p.deltaMinor);
  }
  return {
    expense(row: Expense) {
      const computed = row.splitMethod === "imported_net" ? null : validateAndComputeLedgerDeltas({
        totalMinor: row.totalMinor, contributions: row.participants, shares: row.participants,
      });
      if (!computed && !row.importedNet?.netAllocations.length) throw new RangeError("Missing imported net");
      expected(row.currency, {
        netDeltas: computed?.netDeltas ?? row.importedNet!.netAllocations.map(n =>
          ({ personId: n.personId, deltaMinor: n.netMinor })),
        pairDeltas: row.pairAllocations.length ? row.pairAllocations : computed?.pairDeltas ?? [],
      });
    },
    settlement(row: { currency: string; fromPersonId: string; toPersonId: string; amountMinor: number }) {
      expected(row.currency, computeSettlementDeltas(row));
    },
    net(currency: string, person: string, amount: number) {
      add(projection, key(currency, person), amount);
      if (deep) add(nets, key(currency, person), -amount);
    },
    pair(currency: string, low: string, high: string, amount: number) {
      checkPair(low, high);
      add(projection, key(currency, low), -amount);
      add(projection, key(currency, high), amount);
      if (deep) add(pairs, key(currency, low, high), -amount);
    },
    result: () => ({ projection: projection.size, nets: nets.size, pairs: pairs.size }),
  };
}
