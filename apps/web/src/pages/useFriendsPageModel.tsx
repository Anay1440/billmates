import {
  pairBalanceRecordSchema,
  type GroupMemberInput,
  type GuestRecord,
  type PairBalanceRecord,
} from "@billmates/schemas";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { formatSignedMultiCurrency } from "../common/multiCurrency";
import { useExchangeRates } from "../common/useExchangeRates";
import { useAppShell } from "../components/AppShell";
import { type SettlePersonOption } from "../components/SettleModal";
import { usePictures } from "../common/usePictures";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { getServices } from "../firebase";
import { computeFriendBalances } from "../utils/friendBalances";
import {
  isFriendUnsettled,
  matchesFriendQuery,
  type FriendFilter,
} from "../utils/friendFilter";
import { linkedFriendUids } from "../utils/memberSearch";

export function useFriendsPageModel({
  adding = false,
  friendUid,
}: {
  adding?: boolean;
  friendUid?: string;
}) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<"Search" | "QR invite">("Search");
  const { account, friends, guests, openAddExpense } = useAppShell();
  const {
    discoverProfile,
    sendFriendRequest,
    respondFriendRequest,
    removeFriend,
    createGuest,
    removeGuest,
    createInvitation,
  } = useAuth();

  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [respondingRequest, setRespondingRequest] = useState<{
    pairId: string;
    decision: "accept" | "decline";
  } | null>(null);

  const [pairBalances, setPairBalances] = useState<PairBalanceRecord[]>([]);
  const [balancesLoading, setBalancesLoading] = useState(true);
  const [balancesError, setBalancesError] = useState<string | null>(null);

  // Friend QR invite state
  const [friendInviteUrl, setFriendInviteUrl] = useState<string | null>(null);
  const [qrBusy, setQrBusy] = useState(false);

  // Guest claim invitation
  const [guestBusy, setGuestBusy] = useState(false);
  const [inviteGuest, setInviteGuest] = useState<GuestRecord | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [guestInviteUrl, setGuestInviteUrl] = useState<string | null>(null);
  const [guestInviteError, setGuestInviteError] = useState<string | null>(null);

  // Settle modal state
  const [settleTarget, setSettleTarget] = useState<{
    people: SettlePersonOption[];
    title: string;
  } | null>(null);

  // Remove friend / guest confirm state
  const [removeTarget, setRemoveTarget] = useState<
    | { kind: "friend"; pairId: string; displayName: string }
    | { kind: "guest"; guestId: string; displayName: string }
    | null
  >(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  // Friend directory search & quick filter state
  const [friendSearch, setFriendSearch] = useState("");
  const [friendFilter, setFriendFilter] = useState<FriendFilter>("friends");

  useEffect(() => {
    if (adding) return;
    setBalancesLoading(true);
    setBalancesError(null);
    const { db } = getServices();
    const pairQ = query(
      collection(db, "pairBalances"),
      where("authorizedUids", "array-contains", account.uid),
    );
    return onSnapshot(
      pairQ,
      (snap) => {
        if (snap.metadata.fromCache && snap.empty) return;
        const loaded: PairBalanceRecord[] = [];
        for (const docSnap of snap.docs) {
          const parsed = pairBalanceRecordSchema.safeParse(docSnap.data());
          if (parsed.success) loaded.push(parsed.data);
        }
        setPairBalances(loaded);
        setBalancesLoading(false);
        setBalancesError(null);
      },
      (err) => {
        setBalancesError(formatFirebaseError(err));
        setBalancesLoading(false);
      },
    );
  }, [account.uid, adding]);

  async function handleAddFriend(member: GroupMemberInput) {
    setError(null);
    setActionBusy(true);
    try {
      if (member.kind === "guest") {
        await createGuest({ displayName: member.displayName });
      } else {
        await sendFriendRequest({ targetUid: member.uid });
      }
      navigate("/app/friends", { replace: true });
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRespond(pairId: string, decision: "accept" | "decline") {
    setError(null);
    setActionBusy(true);
    setRespondingRequest({ pairId, decision });
    try {
      await respondFriendRequest({ pairId, decision });
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setActionBusy(false);
      setRespondingRequest(null);
    }
  }

  async function handleConfirmRemove() {
    if (!removeTarget) return;
    setRemoveError(null);
    setRemoveBusy(true);
    try {
      if (removeTarget.kind === "guest") {
        await removeGuest({ guestId: removeTarget.guestId });
        setRemoveTarget(null);
      } else {
        await removeFriend({ pairId: removeTarget.pairId });
        const wasViewingRemoved = Boolean(friendUid);
        setRemoveTarget(null);
        if (wasViewingRemoved) {
          navigate("/app/friends", { replace: true });
        }
      }
    } catch (err) {
      setRemoveError(formatFirebaseError(err));
    } finally {
      setRemoveBusy(false);
    }
  }

  async function handleGenerateFriendQr() {
    setError(null);
    setQrBusy(true);
    try {
      const res = await createInvitation({ kind: "friend" });
      setFriendInviteUrl(`${window.location.origin}${res.invitePath}`);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setQrBusy(false);
    }
  }

  async function handleCreateGuestInvite(event: FormEvent) {
    event.preventDefault();
    if (!inviteGuest) return;
    setGuestInviteError(null);
    setGuestBusy(true);
    try {
      const res = await createInvitation({
        kind: "guest_claim",
        guestId: inviteGuest.guestId,
        invitedEmail: inviteEmail.trim(),
      });
      setGuestInviteUrl(`${window.location.origin}${res.invitePath}`);
    } catch (err) {
      setGuestInviteError(formatFirebaseError(err));
    } finally {
      setGuestBusy(false);
    }
  }

  const acceptedFriends = friends.filter((f) => f.status === "accepted");
  const incomingRequests = friends.filter((f) => f.status === "pending" && f.recipientUid === account.uid);
  const outgoingRequests = friends.filter((f) => f.status === "pending" && f.senderUid === account.uid);
  const existingFriendUids = linkedFriendUids(friends, account.uid);
  const pictures = usePictures(
    adding
      ? []
      : [...acceptedFriends, ...incomingRequests, ...outgoingRequests].map((friend) =>
          friend.senderUid === account.uid ? friend.recipientUid : friend.senderUid,
        ),
  );
  const unclaimedGuests = guests.filter((g) => !g.claimedByUid);

  const hasForeignPairCurrency = pairBalances.some(
    (p) => p.amountMinor !== 0 && p.currency !== account.defaultCurrency,
  );
  const { rateInfo } = useExchangeRates(
    account.uid,
    account.defaultCurrency,
    !adding && hasForeignPairCurrency,
  );

  const myPersonIds = new Set<string>([account.uid, ...account.claimedGuestIds]);

  function getFriendOtherIds(personId: string): Set<string> {
    const otherIds = new Set<string>([personId]);
    for (const guest of guests) {
      if (guest.claimedByUid === personId) {
        otherIds.add(guest.guestId);
      }
    }
    return otherIds;
  }

  function getFriendBalances(personId: string) {
    return computeFriendBalances({
      pairBalances,
      myIds: myPersonIds,
      otherIds: getFriendOtherIds(personId),
    });
  }

  const filteredFriends =
    friendFilter === "friends" || friendFilter === "unsettled"
      ? acceptedFriends.filter((f) => {
          const other = f.senderUid === account.uid ? f.recipientProfile : f.senderProfile;
          if (!matchesFriendQuery(other, friendSearch)) return false;
          if (friendFilter === "unsettled" && !isFriendUnsettled(getFriendBalances(other.uid))) {
            return false;
          }
          return true;
        })
      : [];

  const filteredGuests =
    friendFilter === "guests" || friendFilter === "unsettled"
      ? unclaimedGuests.filter((g) => {
          if (!matchesFriendQuery({ displayName: g.displayName }, friendSearch)) return false;
          if (friendFilter === "unsettled" && !isFriendUnsettled(getFriendBalances(g.guestId))) {
            return false;
          }
          return true;
        })
      : [];

  const filteredIncomingRequests =
    friendFilter === "requests"
      ? incomingRequests.filter((req) => matchesFriendQuery(req.senderProfile, friendSearch))
      : [];

  const filteredOutgoingRequests =
    friendFilter === "requests"
      ? outgoingRequests.filter((req) => matchesFriendQuery(req.recipientProfile, friendSearch))
      : [];

  const selectedFriendship = friendUid
    ? acceptedFriends.find((f) => {
        const other = f.senderUid === account.uid ? f.recipientProfile : f.senderProfile;
        return other.uid === friendUid;
      }) ?? null
    : null;

  function renderFriendBalances(personId: string) {
    if (balancesError) {
      return <span className="text-xs text-[var(--bm-text-muted)]">Balance unavailable</span>;
    }
    if (balancesLoading) {
      return <span className="text-xs text-[var(--bm-text-muted)]">Loading balance…</span>;
    }
    const matches = getFriendBalances(personId);
    if (matches.length === 0) {
      return <span className="text-xs text-[var(--bm-text-muted)]">Settled</span>;
    }

    const positivePrefix = "Owes you";
    const negativePrefix = "You owe";
    const formatted = formatSignedMultiCurrency({
      entries: matches
        .filter((entry) => entry.totalMinor !== 0)
        .map((entry) => ({
          currency: entry.currency,
          amountMinor: entry.totalMinor,
        })),
      displayCurrency: account.defaultCurrency,
      snapshot: rateInfo,
      positivePrefix,
      negativePrefix,
    });
    if (!formatted) {
      return <span className="text-xs text-[var(--bm-text-muted)]">Settled</span>;
    }
    const toneClass =
      formatted.tone === "positive"
        ? "text-[var(--bm-positive)]"
        : formatted.tone === "negative"
          ? "text-[var(--bm-negative)]"
          : "text-[var(--bm-text-muted)]";
    const parts = (() => {
      if (formatted.text.includes(" · ")) return null;
      if (formatted.text.startsWith(`${positivePrefix} `)) {
        return {
          prefix: `${positivePrefix} `,
          amount: formatted.text.slice(positivePrefix.length + 1),
        };
      }
      if (formatted.text.startsWith(`${negativePrefix} `)) {
        return {
          prefix: `${negativePrefix} `,
          amount: formatted.text.slice(negativePrefix.length + 1),
        };
      }
      return null;
    })();
    return (
      <span className="text-xs font-semibold">
        {parts ? (
          <>
            <span>{parts.prefix}</span>
            <span className={toneClass}>{parts.amount}</span>
          </>
        ) : (
          <span className={toneClass}>{formatted.text}</span>
        )}
      </span>
    );
  }

  return {
    adding,
    method,
    setMethod,
    account,
    friends,
    discoverProfile,
    existingFriendUids,
    guests,
    openAddExpense,
    error,
    setError,
    actionBusy,
    respondingRequest,
    friendInviteUrl,
    setFriendInviteUrl,
    qrBusy,
    guestBusy,
    inviteGuest,
    setInviteGuest,
    inviteEmail,
    setInviteEmail,
    guestInviteUrl,
    setGuestInviteUrl,
    guestInviteError,
    setGuestInviteError,
    settleTarget,
    setSettleTarget,
    removeTarget,
    setRemoveTarget,
    removeBusy,
    removeError,
    setRemoveError,
    handleAddFriend,
    handleRespond,
    handleConfirmRemove,
    handleGenerateFriendQr,
    handleCreateGuestInvite,
    acceptedFriends,
    filteredFriends,
    filteredGuests,
    filteredIncomingRequests,
    filteredOutgoingRequests,
    selectedFriendship,
    friendUid,
    friendSearch,
    setFriendSearch,
    friendFilter,
    setFriendFilter,
    balancesLoading,
    balancesError,
    rateInfo,
    myPersonIds,
    getFriendOtherIds,
    getFriendBalances,
    incomingRequests,
    outgoingRequests,
    pictures,
    unclaimedGuests,
    renderFriendBalances,
  };
}
export type FriendsPageModel = NonNullable<ReturnType<typeof useFriendsPageModel>>;
