import type {
  FriendshipRecord,
  GroupSummary,
  GuestRecord,
  UserAccount,
} from "@billmates/schemas";
import { friendPairScopeIds } from "../utils/friendFilter";

type Destination = {
  name: string;
  to: string;
  avatarUrl?: string | null;
  uid?: string;
};

export function balanceDestinations({
  account,
  groups,
  friends,
  guests,
}: {
  account: Pick<UserAccount, "uid" | "claimedGuestIds">;
  groups: readonly (Pick<GroupSummary, "groupId" | "name"> & {
    avatarUrl?: string | null;
  })[];
  friends: readonly Pick<
    FriendshipRecord,
    "status" | "senderUid" | "senderProfile" | "recipientProfile"
  >[];
  guests: readonly Pick<
    GuestRecord,
    "guestId" | "displayName" | "claimedByUid"
  >[];
}) {
  const groupLinks = new Map<string, Destination>(
    groups.map((group) => [
      group.groupId,
      {
        name: group.name,
        to: "/app/groups/" + group.groupId,
        avatarUrl: group.avatarUrl ?? null,
      },
    ]),
  );
  const people = new Map<string, Destination>();
  const viewer = [account.uid, ...account.claimedGuestIds];
  const accepted = new Map<string, Destination>();
  for (const friend of friends) {
    if (friend.status !== "accepted") continue;
    const other =
      friend.senderUid === account.uid
        ? friend.recipientProfile
        : friend.senderProfile;
    const destination: Destination = {
      name: other.displayName,
      to: "/app/friends/" + other.uid,
      uid: other.uid,
    };
    accepted.set(other.uid, destination);
    for (const scope of friendPairScopeIds(viewer, [other.uid]))
      people.set(scope, destination);
  }
  for (const guest of guests) {
    if (viewer.includes(guest.guestId)) continue;
    const destination = guest.claimedByUid
      ? accepted.get(guest.claimedByUid)
      : undefined;
    for (const scope of friendPairScopeIds(viewer, [guest.guestId])) {
      people.set(
        scope,
        destination ?? {
          name: guest.displayName,
          to: guest.claimedByUid ? "/app/activity" : "/app/friends?tab=guests",
        },
      );
    }
  }
  return { groupLinks, people };
}
