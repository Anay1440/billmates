import type { BalanceRecord, PairBalanceRecord, UserAccount } from "@billmates/schemas";
import type { CurrencySignedAmount } from "./currencyGroups";

type Viewer = Pick<UserAccount, "uid" | "claimedGuestIds">;

export function isViewerBalance(balance: Pick<BalanceRecord, "personId" | "uid">, viewer: Viewer) {
  return (
    balance.uid === viewer.uid ||
    balance.personId === viewer.uid ||
    viewer.claimedGuestIds.includes(balance.personId)
  );
}

// An unsimplified ledger can have debts in both directions even at zero net.
// Keep the two sides separate, and ignore pairs entirely outside the account.
export function directGroupAmounts(
  pairs: readonly Pick<PairBalanceRecord, "personLow" | "personHigh" | "amountMinor" | "currency">[],
  viewer: Viewer,
): CurrencySignedAmount[] {
  const ids = new Set([viewer.uid, ...viewer.claimedGuestIds]);
  const totals = new Map<string, CurrencySignedAmount>();
  for (const pair of pairs) {
    const low = ids.has(pair.personLow);
    if (low === ids.has(pair.personHigh) || !pair.amountMinor) continue;
    const amount = low ? pair.amountMinor : -pair.amountMinor;
    const key = pair.currency + Math.sign(amount);
    totals.set(key, {
      currency: pair.currency,
      amountMinor: (totals.get(key)?.amountMinor ?? 0) + amount,
    });
  }
  return [...totals.values()];
}
