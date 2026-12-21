import { describe, expect, it } from "vitest";
import {
  buildFriendDirectorySections,
  expenseInvolvesPair,
  FRIEND_FILTER_OPTIONS,
  friendPairScopeIds,
  getFriendEmptyMessage,
  isFriendUnsettled,
  matchesFriendQuery,
} from "../../apps/web/src/utils/friendFilter";

describe("friendFilter", () => {
  describe("isFriendUnsettled", () => {
    it("returns false for empty or zero net balances", () => {
      expect(isFriendUnsettled([])).toBe(false);
      expect(
        isFriendUnsettled([
          { currency: "INR", totalMinor: 0, standaloneMinor: 500, groupMinor: -500 },
        ]),
      ).toBe(false);
    });

    it("returns true when any currency has a non-zero net balance", () => {
      expect(
        isFriendUnsettled([
          { currency: "INR", totalMinor: 0, standaloneMinor: 0, groupMinor: 0 },
          { currency: "USD", totalMinor: -250, standaloneMinor: -250, groupMinor: 0 },
        ]),
      ).toBe(true);
    });
  });

  describe("matchesFriendQuery", () => {
    const profile = { displayName: "Priya Sharma", username: "priya_s" };

    it("matches empty query", () => {
      expect(matchesFriendQuery(profile, "")).toBe(true);
      expect(matchesFriendQuery(profile, "   ")).toBe(true);
    });

    it("matches display name or username with optional leading @", () => {
      expect(matchesFriendQuery(profile, "priya")).toBe(true);
      expect(matchesFriendQuery(profile, "SHARMA")).toBe(true);
      expect(matchesFriendQuery(profile, "@priya_s")).toBe(true);
      expect(matchesFriendQuery(profile, "priya sharma")).toBe(true);
      expect(matchesFriendQuery(profile, "dev")).toBe(false);
      expect(matchesFriendQuery(profile, "priya dev")).toBe(false);
    });

    it("matches display name when username is omitted for guests", () => {
      expect(matchesFriendQuery({ displayName: "Asha Guest" }, "asha")).toBe(true);
      expect(matchesFriendQuery({ displayName: "Asha Guest" }, "dev")).toBe(false);
    });
  });

  describe("FRIEND_FILTER_OPTIONS", () => {
    it("lists friends, guests, and requests in order", () => {
      expect(FRIEND_FILTER_OPTIONS.map((opt) => opt.id)).toEqual([
        "friends",
        "guests",
        "requests",
      ]);
    });
  });

  describe("getFriendEmptyMessage", () => {
    it("returns a search message when a query is active", () => {
      expect(getFriendEmptyMessage("friends", true)).toBe("No friends match your search.");
      expect(getFriendEmptyMessage("guests", true)).toBe("No guests match your search.");
      expect(getFriendEmptyMessage("requests", true)).toBe("No requests match your search.");
    });

    it("returns filter-specific messages without a query", () => {
      expect(getFriendEmptyMessage("friends", false)).toContain("No friends yet.");
      expect(getFriendEmptyMessage("guests", false)).toBe("No guests yet.");
      expect(getFriendEmptyMessage("requests", false)).toBe("No pending friend requests.");
    });
  });

  describe("buildFriendDirectorySections", () => {
    it("separates unsettled and settled items sorted alphabetically by label", () => {
      const items = [
        { name: "Zoe", unsettled: false },
        { name: "Dev", unsettled: true },
        { name: "Asha", unsettled: false },
        { name: "Ben", unsettled: true },
      ];
      const sections = buildFriendDirectorySections(
        items,
        (item) => item.unsettled,
        (item) => item.name,
      );
      expect(sections.unsettled.map((item) => item.name)).toEqual(["Ben", "Dev"]);
      expect(sections.settled.map((item) => item.name)).toEqual(["Asha", "Zoe"]);
    });
  });

  describe("friendPairScopeIds", () => {
    it("computes canonical deduplicated standalone scope IDs", () => {
      const ids = friendPairScopeIds(["uid_b", "guest_1"], ["uid_a", "uid_b"]);
      expect(ids).toEqual([
        "standalone_uid_a__uid_b",
        "standalone_guest_1__uid_a",
        "standalone_guest_1__uid_b",
      ]);
    });
  });

  describe("expenseInvolvesPair", () => {
    const myIds = new Set(["me", "my_guest"]);
    const otherIds = new Set(["priya", "priya_guest"]);

    it("matches standalone expenses involving both people", () => {
      expect(
        expenseInvolvesPair(
          { scopeType: "standalone", participantIds: ["me", "priya"] },
          myIds,
          otherIds,
        ),
      ).toBe(true);
      expect(
        expenseInvolvesPair(
          { scopeType: "standalone", participantIds: ["my_guest", "priya", "dev"] },
          myIds,
          otherIds,
        ),
      ).toBe(true);
    });

    it("ignores non-standalone or unrelated standalone expenses", () => {
      expect(
        expenseInvolvesPair(
          { scopeType: "group", participantIds: ["me", "priya"] },
          myIds,
          otherIds,
        ),
      ).toBe(false);
      expect(
        expenseInvolvesPair(
          { scopeType: "standalone", participantIds: ["me", "dev"] },
          myIds,
          otherIds,
        ),
      ).toBe(false);
    });
  });
});
