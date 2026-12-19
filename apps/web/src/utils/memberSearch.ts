import type { FriendshipRecord, PublicProfile } from "@billmates/schemas";

export const MEMBER_SEARCH_DEBOUNCE_MS = 350;
const MAX_FRIEND_SUGGESTIONS = 6;

export function acceptedFriendProfiles(
  friends: readonly FriendshipRecord[],
  currentUid: string,
): PublicProfile[] {
  const profiles: PublicProfile[] = [];
  const seen = new Set<string>();
  for (const record of friends) {
    if (record.status !== "accepted") continue;
    const other =
      record.senderUid === currentUid ? record.recipientProfile : record.senderProfile;
    if (other.uid === currentUid || seen.has(other.uid)) continue;
    seen.add(other.uid);
    profiles.push(other);
  }
  return profiles;
}

export function filterFriendProfiles(
  friends: readonly PublicProfile[],
  query: string,
  excludeUids: ReadonlySet<string>,
  limit = MAX_FRIEND_SUGGESTIONS,
): PublicProfile[] {
  const normalized = query.trim().replace(/^@+/, "").toLowerCase();
  if (!normalized) return [];
  const matches: PublicProfile[] = [];

  for (const profile of friends) {
    if (excludeUids.has(profile.uid)) continue;
    if (
      profile.displayName.toLowerCase().includes(normalized) ||
      profile.username.toLowerCase().includes(normalized)
    ) {
      matches.push(profile);
      if (matches.length >= limit) break;
    }
  }

  return matches;
}

export function linkedFriendUids(
  friends: readonly FriendshipRecord[],
  currentUid: string,
): Set<string> {
  const uids = new Set<string>([currentUid]);
  for (const record of friends) {
    if (record.status === "declined") continue;
    uids.add(record.senderUid === currentUid ? record.recipientUid : record.senderUid);
  }
  return uids;
}

export function shouldLookupProfile(query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return false;
  if (trimmed.includes("@") && !trimmed.startsWith("@")) {
    return trimmed.includes(".");
  }
  return trimmed.replace(/^@+/, "").length >= 3;
}

export function guestDisplayNameFromQuery(query: string): string | null {
  const trimmed = query.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) return null;
  return trimmed.slice(0, 60);
}
