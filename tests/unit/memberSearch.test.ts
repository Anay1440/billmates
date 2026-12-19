import type { FriendshipRecord, PublicProfile } from "../../packages/schemas/src";
import { describe, expect, it } from "vitest";
import {
  acceptedFriendProfiles,
  filterFriendProfiles,
  friendStatusForUid,
  guestDisplayNameFromQuery,
  linkedFriendUids,
  MEMBER_SEARCH_DEBOUNCE_MS,
  shouldLookupProfile,
} from "../../apps/web/src/utils/memberSearch";

const me: PublicProfile = {
  uid: "uid-me",
  displayName: "Anay",
  username: "anay",
  avatarUrl: null,
};

const priya: PublicProfile = {
  uid: "uid-priya",
  displayName: "Priya Sharma",
  username: "priya_s",
  avatarUrl: null,
};

const dev: PublicProfile = {
  uid: "uid-dev",
  displayName: "Dev Patel",
  username: "devp",
  avatarUrl: null,
};

const pendingUser: PublicProfile = {
  uid: "uid-pending",
  displayName: "Pending Person",
  username: "pending",
  avatarUrl: null,
};

function makeFriendship(
  id: string,
  sender: PublicProfile,
  recipient: PublicProfile,
  status: FriendshipRecord["status"],
): FriendshipRecord {
  return {
    pairId: id,
    pairUids: [sender.uid, recipient.uid],
    senderUid: sender.uid,
    recipientUid: recipient.uid,
    senderProfile: sender,
    recipientProfile: recipient,
    status,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("memberSearch", () => {
  it("uses a debounce delay of at least 300ms", () => {
    expect(MEMBER_SEARCH_DEBOUNCE_MS).toBeGreaterThanOrEqual(300);
  });

  it("extracts only accepted, unique, non-self friend profiles", () => {
    const friends = [
      makeFriendship("p1", me, priya, "accepted"),
      makeFriendship("p2", dev, me, "accepted"),
      makeFriendship("p3", me, priya, "accepted"),
      makeFriendship("p4", me, pendingUser, "pending"),
    ];

    expect(acceptedFriendProfiles(friends, me.uid)).toEqual([priya, dev]);
  });

  it("filters friends only once a query is typed and excludes existing UIDs", () => {
    const profiles = [priya, dev];

    expect(filterFriendProfiles(profiles, "", new Set())).toEqual([]);
    expect(filterFriendProfiles(profiles, "   ", new Set())).toEqual([]);
    expect(filterFriendProfiles(profiles, "@", new Set())).toEqual([]);
    expect(filterFriendProfiles(profiles, "pri", new Set())).toEqual([priya]);
    expect(filterFriendProfiles(profiles, "@dev", new Set())).toEqual([dev]);
    expect(filterFriendProfiles(profiles, "pri", new Set([priya.uid]))).toEqual([]);
    expect(filterFriendProfiles(profiles, "zzz", new Set())).toEqual([]);
  });

  it("collects linked friend UIDs, excludes declined pairs and keeps self", () => {
    const friends = [
      makeFriendship("p1", me, priya, "accepted"),
      makeFriendship("p2", dev, me, "pending"),
      makeFriendship("p3", me, pendingUser, "declined"),
    ];

    expect(linkedFriendUids(friends, me.uid)).toEqual(
      new Set([me.uid, priya.uid, dev.uid]),
    );
  });

  it("gates remote profile lookup to plausible usernames or emails", () => {
    expect(shouldLookupProfile("")).toBe(false);
    expect(shouldLookupProfile("ab")).toBe(false);
    expect(shouldLookupProfile("@ab")).toBe(false);
    expect(shouldLookupProfile("abc")).toBe(true);
    expect(shouldLookupProfile("@priya")).toBe(true);
    expect(shouldLookupProfile("bob@")).toBe(false);
    expect(shouldLookupProfile("bob@example.com")).toBe(true);
  });

  it("returns guest display names only for non-handle, non-email input", () => {
    expect(guestDisplayNameFromQuery("")).toBeNull();
    expect(guestDisplayNameFromQuery("   ")).toBeNull();
    expect(guestDisplayNameFromQuery("@priya")).toBeNull();
    expect(guestDisplayNameFromQuery("bob@example.com")).toBeNull();
    expect(guestDisplayNameFromQuery("  Priya  ")).toBe("Priya");
    expect(guestDisplayNameFromQuery("a".repeat(80))).toHaveLength(60);
  });

  it("reports friend status for a target UID", () => {
    const friends = [
      makeFriendship("p1", me, priya, "accepted"),
      makeFriendship("p2", me, dev, "pending"),
      makeFriendship("p3", pendingUser, me, "pending"),
      makeFriendship("p4", me, { ...dev, uid: "uid-declined" }, "declined"),
    ];

    expect(friendStatusForUid(friends, me.uid, priya.uid)).toBe("accepted");
    expect(friendStatusForUid(friends, me.uid, dev.uid)).toBe("pending_outgoing");
    expect(friendStatusForUid(friends, me.uid, pendingUser.uid)).toBe("pending_incoming");
    expect(friendStatusForUid(friends, me.uid, "uid-declined")).toBe("none");
    expect(friendStatusForUid(friends, me.uid, "uid-stranger")).toBe("none");
  });
});
