import { canonicalPairKey } from "@billmates/core";
import type { ExpenseRecord } from "@billmates/schemas";
import type { FriendCurrencyBalance } from "./friendBalances";

export type FriendFilter = "friends" | "unsettled" | "guests" | "requests";

export const FRIEND_FILTER_OPTIONS: readonly { id: FriendFilter; label: string }[] = [
  { id: "friends", label: "Friends" },
  { id: "unsettled", label: "Unsettled" },
  { id: "guests", label: "Guests" },
  { id: "requests", label: "Requests" },
];

export function getFriendEmptyMessage(filter: FriendFilter, hasSearch: boolean): string {
  if (hasSearch) {
    return filter === "requests"
      ? "No requests match your search."
      : "No friends or guests match your search.";
  }
  switch (filter) {
    case "friends":
      return "No friends yet. Choose Add friend to send a request or share an invite.";
    case "unsettled":
      return "You are settled up with everyone.";
    case "guests":
      return "No guests yet.";
    case "requests":
      return "No pending friend requests.";
  }
}

export function isFriendUnsettled(
  balances: readonly FriendCurrencyBalance[],
): boolean {
  return balances.some((entry) => entry.totalMinor !== 0);
}

export function matchesFriendQuery(
  profile: { displayName: string; username?: string },
  query: string,
): boolean {
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((term) => term.replace(/^@+/, ""))
    .filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = `${profile.displayName} ${profile.username ?? ""}`.toLowerCase();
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
