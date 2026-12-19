import type { CurrencyCode } from "@billmates/core";
import type { PairBalanceRecord } from "@billmates/schemas";

export interface FriendCurrencyBalance {
  readonly currency: CurrencyCode;
  readonly totalMinor: number;
  readonly standaloneMinor: number;
  readonly groupMinor: number;
}

/**
 * Aggregate bilateral pair balances between the signed-in user (`myIds`)
 * and a friend or guest (`otherIds`) across standalone and group scopes.
 *
 * Positive amounts mean the other person owes the signed-in user;
 * negative amounts mean the signed-in user owes the other person.
 * Currencies are never converted or summed across different codes.
 */
export function computeFriendBalances(args: {
  readonly pairBalances: readonly PairBalanceRecord[];
  readonly myIds: ReadonlySet<string>;
  readonly otherIds: ReadonlySet<string>;
}): FriendCurrencyBalance[] {
  const byCurrency = new Map<
    CurrencyCode,
    { standaloneMinor: number; groupMinor: number }
  >();

  for (const pair of args.pairBalances) {
    if (pair.amountMinor === 0) continue;

    const iAmLow = args.myIds.has(pair.personLow);
    const iAmHigh = args.myIds.has(pair.personHigh);
    const otherIsLow = args.otherIds.has(pair.personLow);
    const otherIsHigh = args.otherIds.has(pair.personHigh);

    // Must connect the signed-in user directly with the target friend/guest.
    // Ignores unrelated group pairs between two other members.
    let myNet = 0;
    if (iAmLow && otherIsHigh) {
      myNet = pair.amountMinor;
    } else if (iAmHigh && otherIsLow) {
      myNet = -pair.amountMinor;
    } else {
      continue;
    }

    const current = byCurrency.get(pair.currency) ?? {
      standaloneMinor: 0,
      groupMinor: 0,
    };
    if (pair.scopeType === "standalone") {
      current.standaloneMinor += myNet;
    } else {
      current.groupMinor += myNet;
    }
    byCurrency.set(pair.currency, current);
  }

  const results: FriendCurrencyBalance[] = [];
  for (const [currency, entry] of byCurrency.entries()) {
    const totalMinor = entry.standaloneMinor + entry.groupMinor;
    if (
      totalMinor === 0 &&
      entry.standaloneMinor === 0 &&
      entry.groupMinor === 0
    ) {
      continue;
    }
    results.push({
      currency,
      totalMinor,
      standaloneMinor: entry.standaloneMinor,
      groupMinor: entry.groupMinor,
    });
  }

  results.sort((a, b) => a.currency.localeCompare(b.currency));
  return results;
}
