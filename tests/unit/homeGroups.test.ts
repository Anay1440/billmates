import { balanceDestinations } from "../../apps/web/src/pages/balanceDestinations";
import { describe, expect, it } from "vitest";
import { directGroupAmounts, isViewerBalance } from "../../apps/web/src/common/viewerBalances";

describe("viewer group balances", () => {
  const viewer = { uid: "me", claimedGuestIds: ["guest"] };
  it("includes the viewer and claimed identities but excludes other members", () => {
    expect(isViewerBalance({ uid: null, personId: "me" }, viewer)).toBe(true);
    expect(isViewerBalance({ uid: null, personId: "guest" }, viewer)).toBe(true);
    expect(isViewerBalance({ uid: "me", personId: "linked" }, viewer)).toBe(true);
    expect(isViewerBalance({ uid: "other", personId: "other" }, viewer)).toBe(false);
  });

  it("keeps direct debts in each direction even at zero net and ignores unrelated obligations", () => {
    const unrelated = { personLow: "a", personHigh: "b", currency: "INR" as const, amountMinor: 200 };
    expect(directGroupAmounts([unrelated], viewer)).toEqual([]);
    expect(
      directGroupAmounts(
        [
          unrelated,
          { ...unrelated, personHigh: "me" },
          { ...unrelated, personLow: "me", personHigh: "z", amountMinor: 100 },
          { ...unrelated, personLow: "guest", personHigh: "x", amountMinor: 100 },
          { ...unrelated, personLow: "guest", personHigh: "me" },
          { ...unrelated, personHigh: "guest", currency: "USD", amountMinor: -30 },
        ],
        viewer,
      ),
    ).toEqual([
      { currency: "INR", amountMinor: -200 },
      { currency: "INR", amountMinor: 200 },
      { currency: "USD", amountMinor: 30 },
    ]);
  });
});

it("links standalone balances by either person's claimed identity and skips pending friends", () => {
  const me = { uid: "me", displayName: "Sam", username: "sam", avatarUrl: null };
  const friend = { ...me, uid: "alex", displayName: "Alex" };
  const { people, groupLinks } = balanceDestinations({
    account: { uid: "me", claimedGuestIds: ["old"] },
    groups: [{ groupId: "trip", name: "Weekend", avatarUrl: "data:image/jpeg;base64,/9j/abc=" }],
    friends: [
      { status: "accepted", senderUid: "alex", senderProfile: friend, recipientProfile: me },
      { status: "pending", senderUid: "me", senderProfile: me, recipientProfile: { ...friend, uid: "new" } },
    ],
    guests: [
      { guestId: "alias", displayName: "A", claimedByUid: "alex" },
      { guestId: "guest", displayName: "Dev", claimedByUid: null },
      { guestId: "former", displayName: "Lee", claimedByUid: "new" },
    ],
  });
  expect(groupLinks.get("trip")).toEqual({
    name: "Weekend",
    to: "/app/groups/trip",
    avatarUrl: "data:image/jpeg;base64,/9j/abc=",
  });
  expect(people.get("standalone_alex__me")).toEqual({
    name: "Alex",
    to: "/app/friends/alex",
    uid: "alex",
  });
  expect(people.get("standalone_alias__old")).toEqual(people.get("standalone_alex__me"));
  expect(people.get("standalone_guest__me")).toEqual({ name: "Dev", to: "/app/friends?tab=guests" });
  expect(people.get("standalone_former__me")?.to).toBe("/app/activity");
  expect(people.has("standalone_me__new")).toBe(false);
});
