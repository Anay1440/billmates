import { Check, ChevronRight, Mail, Search, X } from "lucide-react";
import { Link } from "react-router";
import { IconButton } from "../common/ActionButton";
import { UserAvatar } from "../common/UserAvatar";
import type { FriendsPageModel } from "./useFriendsPageModel";

export function FriendDirectory({ model }: { model: FriendsPageModel }) {
  const {
    account,
    actionBusy,
    respondingRequest,
    setInviteGuest,
    setInviteEmail,
    setGuestInviteUrl,
    setGuestInviteError,
    handleRespond,
    acceptedFriends,
    filteredFriends,
    unsettledCount,
    friendSearch,
    setFriendSearch,
    balanceFilter,
    setBalanceFilter,
    incomingRequests,
    outgoingRequests,
    pictures,
    unclaimedGuests,
    renderFriendBalances,
  } = model;

  const hasFilters = Boolean(friendSearch.trim()) || balanceFilter !== "all";

  return (
    <>
      {/* Incoming / Outgoing Requests */}
      {incomingRequests.length > 0 || outgoingRequests.length > 0 ? (
        <section
          aria-labelledby="requests-heading"
          className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 space-y-3"
        >
          <h2 id="requests-heading" className="text-base font-bold">
            Friend requests
          </h2>
          <ul className="divide-y divide-[var(--bm-border)]">
            {incomingRequests.map((req) => (
              <li key={req.pairId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <UserAvatar
                    displayName={req.senderProfile.displayName}
                    avatarUrl={pictures.get(req.senderProfile.uid)}
                    size="sm"
                  />
                  <div>
                    <div className="text-sm font-semibold">{req.senderProfile.displayName}</div>
                    <div className="text-xs text-[var(--bm-text-muted)]">
                      @{req.senderProfile.username} wants to connect
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <IconButton
                    label="Decline"
                    icon={X}
                    size={15}
                    disabled={actionBusy}
                    loading={
                      respondingRequest?.pairId === req.pairId && respondingRequest.decision === "decline"
                    }
                    onClick={() => void handleRespond(req.pairId, "decline")}
                  />
                  <IconButton
                    label="Accept"
                    icon={Check}
                    size={15}
                    variant="primary"
                    disabled={actionBusy}
                    loading={
                      respondingRequest?.pairId === req.pairId && respondingRequest.decision === "accept"
                    }
                    onClick={() => void handleRespond(req.pairId, "accept")}
                  />
                </div>
              </li>
            ))}

            {outgoingRequests.map((req) => (
              <li key={req.pairId} className="flex items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <UserAvatar
                    displayName={req.recipientProfile.displayName}
                    avatarUrl={pictures.get(req.recipientProfile.uid)}
                    size="sm"
                  />
                  <div>
                    <div className="text-sm font-semibold">{req.recipientProfile.displayName}</div>
                    <div className="text-xs text-[var(--bm-text-muted)]">
                      @{req.recipientProfile.username}
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-[var(--bm-surface-subtle)] px-3 py-1 text-xs font-medium text-[var(--bm-text-muted)]">
                  Pending
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Accepted Friends */}
      <section
        aria-labelledby="friends-list-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="friends-list-heading" className="text-base font-bold">
            Your friends ({acceptedFriends.length})
          </h2>

          {acceptedFriends.length > 0 ? (
            <div
              role="group"
              aria-label="Filter friends by balance"
              className="inline-flex rounded-xl bg-[var(--bm-surface-subtle)] p-1"
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "unsettled", label: `Unsettled (${unsettledCount})` },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={balanceFilter === option.id}
                  onClick={() => setBalanceFilter(option.id)}
                  className="min-h-8 cursor-pointer rounded-lg px-3 text-xs font-semibold text-[var(--bm-text-muted)] aria-pressed:bg-[var(--bm-surface)] aria-pressed:text-[var(--bm-text)] aria-pressed:shadow-sm"
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {acceptedFriends.length > 0 ? (
          <div className="relative">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-3 my-auto text-[var(--bm-text-muted)]"
            />
            <input
              autoComplete="off"
              type="search"
              data-search-clear
              aria-label="Search friends"
              placeholder="Search by name or @username"
              value={friendSearch}
              onChange={(event) => setFriendSearch(event.target.value)}
              className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] py-2.5 pl-9 pr-3 text-sm"
            />
          </div>
        ) : null}

        {acceptedFriends.length === 0 ? (
          <p className="text-xs text-[var(--bm-text-muted)]">
            No friends yet. Choose Add friend to send a request or share an invite.
          </p>
        ) : filteredFriends.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bm-surface-subtle)] px-4 py-3 text-xs text-[var(--bm-text-muted)]">
            <span>
              {balanceFilter === "unsettled" && !friendSearch.trim()
                ? "You are settled up with everyone."
                : "No friends match your search or filter."}
            </span>
            {hasFilters ? (
              <button
                type="button"
                className="font-semibold text-[var(--bm-text)] underline cursor-pointer"
                onClick={() => {
                  setFriendSearch("");
                  setBalanceFilter("all");
                }}
              >
                Clear filters
              </button>
            ) : null}
          </div>
        ) : (
          <nav aria-label="Friend list" className="bm-directory">
            {filteredFriends.map((f) => {
              const other = f.senderUid === account.uid ? f.recipientProfile : f.senderProfile;
              return (
                <Link
                  key={f.pairId}
                  to={`/app/friends/${other.uid}`}
                  className="flex w-full items-center gap-3 border-b last:border-b-0 border-[var(--bm-border)] p-3 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                >
                  <UserAvatar
                    displayName={other.displayName}
                    avatarUrl={pictures.get(other.uid)}
                    size="md"
                  />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{other.displayName}</strong>
                    <span className="block truncate text-xs text-[var(--bm-text-muted)]">
                      @{other.username}
                    </span>
                    <span className="mt-0.5 block">{renderFriendBalances(other.uid)}</span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[var(--bm-text-muted)]" />
                </Link>
              );
            })}
          </nav>
        )}
      </section>

      {unclaimedGuests.length > 0 && (
        <section
          aria-labelledby="guests-heading"
          className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 space-y-4"
        >
          <div>
            <h2 id="guests-heading" className="text-base font-bold">
              Guests
            </h2>
          </div>
          <ul className="divide-y divide-[var(--bm-border)]">
            {unclaimedGuests.map((g) => (
              <li key={g.guestId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{g.displayName}</div>
                  <div className="mt-0.5">{renderFriendBalances(g.guestId)}</div>
                </div>
                <div className="shrink-0">
                  <IconButton
                    label="Invite to claim"
                    icon={Mail}
                    size={15}
                    onClick={() => {
                      setInviteGuest(g);
                      setInviteEmail("");
                      setGuestInviteUrl(null);
                      setGuestInviteError(null);
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
