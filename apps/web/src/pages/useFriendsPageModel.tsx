import {
  pairBalanceRecordSchema,
  type GuestRecord,
  type PairBalanceRecord,
  type PublicProfile,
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

export function useFriendsPageModel({ adding = false }: { adding?: boolean }) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<"Search" | "QR invite" | "Guest">("Search");
  const { account, friends, guests, openAddExpense } = useAppShell();
  const { discoverProfile, sendFriendRequest, respondFriendRequest, createGuest, createInvitation } =
    useAuth();

  const [queryText, setQueryText] = useState("");
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [result, setResult] = useState<PublicProfile | null>(null);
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

  // Guest creation & claim invitation
  const [newGuestName, setNewGuestName] = useState("");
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

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSearched(false);
    if (!queryText.trim()) return;

    setLoading(true);
    try {
      const response = await discoverProfile(queryText);
      setResult(response.profile);
      setSearched(true);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSendRequest(targetUid: string) {
    setError(null);
    setActionBusy(true);
    try {
      await sendFriendRequest({ targetUid });
      navigate("/app/friends", { replace: true });
      setResult(null);
      setQueryText("");
      setSearched(false);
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

  async function handleCreateGuest(event: FormEvent) {
    event.preventDefault();
    if (!newGuestName.trim()) return;
    setError(null);
    setGuestBusy(true);
    try {
      await createGuest({ displayName: newGuestName.trim() });
      setNewGuestName("");
      navigate("/app/friends", { replace: true });
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setGuestBusy(false);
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

  function renderFriendBalances(personId: string) {
    if (balancesError) {
      return <span className="text-xs text-[var(--bm-text-muted)]">Balance unavailable</span>;
    }
    if (balancesLoading) {
      return <span className="text-xs text-[var(--bm-text-muted)]">Loading balance…</span>;
    }
    const otherIds = new Set<string>([personId]);
    for (const guest of guests) {
      if (guest.claimedByUid === personId) {
        otherIds.add(guest.guestId);
      }
    }
    const matches = computeFriendBalances({
      pairBalances,
      myIds: myPersonIds,
      otherIds,
    });
    if (matches.length === 0) {
      return <span className="text-xs text-[var(--bm-text-muted)]">Settled</span>;
    }

    const formatted = formatSignedMultiCurrency({
      entries: matches
        .filter((entry) => entry.totalMinor !== 0)
        .map((entry) => ({
          currency: entry.currency,
          amountMinor: entry.totalMinor,
        })),
      displayCurrency: account.defaultCurrency,
      snapshot: rateInfo,
      positivePrefix: "Owes you",
      negativePrefix: "You owe",
    });
    if (!formatted) {
      return <span className="text-xs text-[var(--bm-text-muted)]">Settled</span>;
    }
    return (
      <span
        className={`text-xs font-semibold ${
          formatted.tone === "positive"
            ? "text-[var(--bm-positive)]"
            : formatted.tone === "negative"
              ? "text-[var(--bm-negative)]"
              : "text-[var(--bm-text-muted)]"
        }`}
      >
        {formatted.text}
      </span>
    );
  }

  return {
    adding,
    method,
    setMethod,
    account,
    friends,
    guests,
    openAddExpense,
    queryText,
    setQueryText,
    loading,
    searched,
    result,
    error,
    setError,
    actionBusy,
    respondingRequest,
    friendInviteUrl,
    setFriendInviteUrl,
    qrBusy,
    newGuestName,
    setNewGuestName,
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
    handleSearch,
    handleSendRequest,
    handleRespond,
    handleGenerateFriendQr,
    handleCreateGuest,
    handleCreateGuestInvite,
    acceptedFriends,
    incomingRequests,
    outgoingRequests,
    pictures,
    unclaimedGuests,
    renderFriendBalances,
  };
}
export type FriendsPageModel = NonNullable<ReturnType<typeof useFriendsPageModel>>;
