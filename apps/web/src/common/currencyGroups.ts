import type { CurrencyCode } from "@billmates/core";
export interface CurrencySignedAmount {
  readonly currency: CurrencyCode;
  readonly amountMinor: number;
}

export interface DirectedObligation {
  readonly fromPersonId: string;
  readonly fromName: string;
  readonly toPersonId: string;
  readonly toName: string;
  readonly currency: CurrencyCode;
  /** Always positive minor units owed from `fromPersonId` to `toPersonId`. */
  readonly amountMinor: number;
}

export interface GroupedPairObligation {
  readonly pairKey: string;
  readonly personAId: string;
  readonly personAName: string;
  readonly personBId: string;
  readonly personBName: string;
  /** Positive means personA owes personB; negative means personB owes personA. */
  readonly amounts: ReadonlyArray<{
    readonly currency: CurrencyCode;
    readonly signedMinor: number;
  }>;
}

export interface PersonCurrencyBalances {
  readonly personId: string;
  readonly uid: string | null;
  readonly displayName: string;
  readonly entries: ReadonlyArray<CurrencySignedAmount>;
}

export function sortByDisplayCurrency(
  a: { readonly currency: string },
  b: { readonly currency: string },
  displayCurrency: string,
): number {
  if (a.currency === displayCurrency && b.currency !== displayCurrency) return -1;
  if (b.currency === displayCurrency && a.currency !== displayCurrency) return 1;
  return a.currency.localeCompare(b.currency);
}

/**
 * Group net balances by person so multi-currency balances render as one row per person.
 */
export function groupBalancesByPerson(
  balances: ReadonlyArray<{
    readonly personId: string;
    readonly uid: string | null;
    readonly displayName: string;
    readonly currency: CurrencyCode;
    readonly netMinor: number;
  }>,
  displayCurrency: CurrencyCode,
): PersonCurrencyBalances[] {
  const byPerson = new Map<
    string,
    {
      personId: string;
      uid: string | null;
      displayName: string;
      byCurrency: Map<CurrencyCode, number>;
    }
  >();

  for (const bal of balances) {
    if (bal.netMinor === 0) continue;
    let entry = byPerson.get(bal.personId);
    if (!entry) {
      entry = {
        personId: bal.personId,
        uid: bal.uid,
        displayName: bal.displayName,
        byCurrency: new Map(),
      };
      byPerson.set(bal.personId, entry);
    }
    entry.byCurrency.set(bal.currency, (entry.byCurrency.get(bal.currency) ?? 0) + bal.netMinor);
  }

  const results: PersonCurrencyBalances[] = [];
  for (const entry of byPerson.values()) {
    const entries = Array.from(entry.byCurrency.entries())
      .filter(([, amount]) => amount !== 0)
      .map(([currency, amountMinor]) => ({ currency, amountMinor }))
      .sort((a, b) => sortByDisplayCurrency(a, b, displayCurrency));
    if (entries.length === 0) continue;
    results.push({
      personId: entry.personId,
      uid: entry.uid,
      displayName: entry.displayName,
      entries,
    });
  }
  return results;
}

/**
 * Group directed obligations by canonical unordered pair so two people with
 * debts in multiple currencies appear in a single row.
 */
export function groupObligationsByPair(
  obligations: ReadonlyArray<DirectedObligation>,
  displayCurrency: CurrencyCode,
): GroupedPairObligation[] {
  const byPair = new Map<
    string,
    {
      pairKey: string;
      personAId: string;
      personAName: string;
      personBId: string;
      personBName: string;
      byCurrency: Map<CurrencyCode, number>;
    }
  >();

  for (const ob of obligations) {
    if (ob.amountMinor <= 0 || ob.fromPersonId === ob.toPersonId) continue;
    const aIsFrom = ob.fromPersonId < ob.toPersonId;
    const personAId = aIsFrom ? ob.fromPersonId : ob.toPersonId;
    const personBId = aIsFrom ? ob.toPersonId : ob.fromPersonId;
    const personAName = aIsFrom ? ob.fromName : ob.toName;
    const personBName = aIsFrom ? ob.toName : ob.fromName;
    const pairKey = `${personAId}__${personBId}`;

    let group = byPair.get(pairKey);
    if (!group) {
      group = {
        pairKey,
        personAId,
        personAName,
        personBId,
        personBName,
        byCurrency: new Map(),
      };
      byPair.set(pairKey, group);
    }

    const signed = aIsFrom ? ob.amountMinor : -ob.amountMinor;
    group.byCurrency.set(ob.currency, (group.byCurrency.get(ob.currency) ?? 0) + signed);
  }

  const results: GroupedPairObligation[] = [];
  for (const group of byPair.values()) {
    const amounts = Array.from(group.byCurrency.entries())
      .filter(([, signedMinor]) => signedMinor !== 0)
      .map(([currency, signedMinor]) => ({ currency, signedMinor }))
      .sort((a, b) => sortByDisplayCurrency(a, b, displayCurrency));
    if (amounts.length === 0) continue;
    results.push({
      pairKey: group.pairKey,
      personAId: group.personAId,
      personAName: group.personAName,
      personBId: group.personBId,
      personBName: group.personBName,
      amounts,
    });
  }
  return results;
}
