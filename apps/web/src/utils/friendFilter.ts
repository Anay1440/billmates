import { canonicalPairKey } from "@billmates/core";
import type { ExpenseRecord, PublicProfile } from "@billmates/schemas";
import type { FriendCurrencyBalance } from "./friendBalances";

export type FriendBalanceFilter = "all" | "unsettled";

export function isFriendUnsettled(
  balances: readonly FriendCurrencyBalance[],
): boolean {
  return balances.some((entry) => entry.totalMinor !== 0);
}

export function matchesFriendQuery(
  profile: Pick<PublicProfile, "displayName" | "username">,
  query: string,
): boolean {
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((term) => term.replace(/^@+/, ""))
    .filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = `${profile.displayName} ${profile.username}`.toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function friendPairScopeIds(
  myIds: readonly string[],
  otherIds: readonly string[],
): string[] {
  const scopeIds = new Set<string>();
  for (const myId of myIds) {
    for (const otherId of otherIds) {
      if (!myId || !otherId || myId === otherId) continue;
      scopeIds.add(`standalone_${canonicalPairKey(myId, otherId).pairKey}`);
    }
  }
  return Array.from(scopeIds);
}

export function expenseInvolvesPair(
  expense: Pick<ExpenseRecord, "scopeType" | "participantIds">,
  myIds: ReadonlySet<string>,
  otherIds: ReadonlySet<string>,
): boolean {
  if (expense.scopeType !== "standalone") return false;
  let hasMe = false;
  let hasOther = false;
  for (const pid of expense.participantIds) {
    if (myIds.has(pid)) hasMe = true;
    if (otherIds.has(pid)) hasOther = true;
    if (hasMe && hasOther) return true;
  }
  return false;
}
