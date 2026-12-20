import { simplifyBalances, type CurrencyCode } from "@billmates/core";
import type { BalanceRecord, PairBalanceRecord } from "@billmates/schemas";
import { sortByDisplayCurrency } from "./currencyGroups";
import type { FriendCurrencyBalance } from "../utils/friendBalances";

export interface SuggestedSettlement {
  readonly id: string;
  readonly fromPersonId: string;
  readonly toPersonId: string;
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
}

function compareSuggestions(
  a: SuggestedSettlement,
  b: SuggestedSettlement,
  defaultCurrency: CurrencyCode,
  isMePerson: (personId: string) => boolean,
): number {
  const rank = (s: SuggestedSettlement) => {
    if (isMePerson(s.fromPersonId)) return 0;
    if (isMePerson(s.toPersonId)) return 1;
    return 2;
  };
  const rankDiff = rank(a) - rank(b);
  if (rankDiff !== 0) return rankDiff;
  const currencyDiff = sortByDisplayCurrency(a, b, defaultCurrency);
  if (currencyDiff !== 0) return currencyDiff;
  return b.amountMinor - a.amountMinor;
}

/**
 * Build exact per-currency suggested settlements for a group ledger.
 * Includes every non-zero obligation, even when the current user is not involved.
 */
export function buildGroupSuggestedSettlements(args: {
  readonly groupBalances: readonly BalanceRecord[];
  readonly pairBalances: readonly PairBalanceRecord[];
  readonly simplifyDebts: boolean;
  readonly isActiveMember: boolean;
  readonly defaultCurrency: CurrencyCode;
  readonly isMePerson: (personId: string) => boolean;
}): SuggestedSettlement[] {
  const suggestions: SuggestedSettlement[] = [];

  if (args.simplifyDebts && args.isActiveMember) {
    const currencies = Array.from(new Set(args.groupBalances.map((b) => b.currency)));
    for (const currency of currencies) {
      const transfers = simplifyBalances(
        args.groupBalances.filter((b) => b.currency === currency),
      );
      for (const t of transfers) {
        if (t.amountMinor <= 0 || t.fromPersonId === t.toPersonId) continue;
        suggestions.push({
          id: `${t.fromPersonId}:${t.toPersonId}:${currency}`,
          fromPersonId: t.fromPersonId,
          toPersonId: t.toPersonId,
          amountMinor: t.amountMinor,
          currency,
        });
      }
    }
  } else {
    for (const p of args.pairBalances) {
      if (p.amountMinor === 0) continue;
      const fromIsLow = p.amountMinor < 0;
      const fromPersonId = fromIsLow ? p.personLow : p.personHigh;
      const toPersonId = fromIsLow ? p.personHigh : p.personLow;
      if (fromPersonId === toPersonId) continue;
      suggestions.push({
        id: `${fromPersonId}:${toPersonId}:${p.currency}`,
        fromPersonId,
        toPersonId,
        amountMinor: Math.abs(p.amountMinor),
        currency: p.currency,
      });
    }
  }

  return suggestions.sort((a, b) =>
    compareSuggestions(a, b, args.defaultCurrency, args.isMePerson),
  );
}

/**
 * Build exact per-currency standalone suggested settlements for a friend ledger.
 * Only uses standalone balances so group obligations are never mixed into standalone repayments.
 */
export function buildFriendSuggestedSettlements(args: {
  readonly balances: readonly FriendCurrencyBalance[];
  readonly myPersonId: string;
  readonly friendPersonId: string;
  readonly defaultCurrency: CurrencyCode;
}): SuggestedSettlement[] {
  const suggestions: SuggestedSettlement[] = [];
  if (args.myPersonId === args.friendPersonId) return suggestions;

  for (const entry of args.balances) {
    if (entry.standaloneMinor === 0) continue;
    const friendOwesMe = entry.standaloneMinor > 0;
    const fromPersonId = friendOwesMe ? args.friendPersonId : args.myPersonId;
    const toPersonId = friendOwesMe ? args.myPersonId : args.friendPersonId;
    suggestions.push({
      id: `${fromPersonId}:${toPersonId}:${entry.currency}`,
      fromPersonId,
      toPersonId,
      amountMinor: Math.abs(entry.standaloneMinor),
      currency: entry.currency,
    });
  }

  const isMe = (personId: string) => personId === args.myPersonId;
  return suggestions.sort((a, b) =>
    compareSuggestions(a, b, args.defaultCurrency, isMe),
  );
}
