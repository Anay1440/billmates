import { Check, ChevronRight, Mail, Search, UserMinus, X } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { IconButton } from "../common/ActionButton";
import { UserAvatar } from "../common/UserAvatar";
import {
  FRIEND_FILTER_OPTIONS,
  getFriendEmptyMessage,
} from "../utils/friendFilter";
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
    setRemoveError,
    setRemoveTarget,
    handleRespond,
    filteredFriends,
    filteredGuests,
    friendSections,
    guestSections,
    incomingRequests,
    filteredIncomingRequests,
    filteredOutgoingRequests,
    friendSearch,
    setFriendSearch,
    friendFilter,
    setFriendFilter,
    pictures,
    renderFriendBalances,
  } = model;

  const hasSearch = Boolean(friendSearch.trim());
  const visibleCount =
    filteredFriends.length +
    filteredGuests.length +
    filteredIncomingRequests.length +
    filteredOutgoingRequests.length;

  const listCardClass =
    "divide-y divide-[var(--bm-border)] overflow-hidden rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)]";

  function renderSection(id: string, title: string, content: ReactNode[]) {
    if (content.length === 0) return null;
    const headingId = `friends-${id}-heading`;
    return (
      <section aria-labelledby={headingId} className="space-y-2">
        <h2
          id={headingId}
          className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--bm-text-muted)]"
        >
          {title} ({content.length})
        </h2>
        <div className={listCardClass}>{content}</div>
      </section>
    );
  }

  function renderFriendRow(f: (typeof filteredFriends)[number]) {
    const other = f.senderUid === account.uid ? f.recipientProfile : f.senderProfile;
    return (
      <Link
        key={f.pairId}
        to={`/app/friends/${other.uid}`}
        className="flex w-full items-center gap-3.5 p-4 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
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
        <ChevronRight
          size={18}
          aria-hidden="true"
          className="shrink-0 text-[var(--bm-text-muted)]"
        />
      </Link>
    );
  }

  function renderGuestRow(g: (typeof filteredGuests)[number]) {
    return (
      <div key={g.guestId} className="flex w-full items-center gap-3.5 p-4 text-left">
        <UserAvatar displayName={g.displayName} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <strong className="truncate text-sm">{g.displayName}</strong>
            <span className="shrink-0 rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
              Guest
            </span>
          </div>
          <div className="mt-0.5">{renderFriendBalances(g.guestId)}</div>
        </div>
        <div className="flex shrink-0 gap-2">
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
          <IconButton
            label={`Remove ${g.displayName}`}
            icon={UserMinus}
            variant="danger"
            onClick={() => {
              setRemoveError(null);
              setRemoveTarget({
                kind: "guest",
                guestId: g.guestId,
                displayName: g.displayName,
              });
            }}
          />
        </div>
      </div>
    );
  }

  function renderIncomingRow(req: (typeof filteredIncomingRequests)[number]) {
    return (
      <div
        key={req.pairId}
        className="flex w-full flex-wrap items-center justify-between gap-3.5 p-4 text-left"
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <UserAvatar
            displayName={req.senderProfile.displayName}
            avatarUrl={pictures.get(req.senderProfile.uid)}
            size="md"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">
              {req.senderProfile.displayName}
            </div>
            <div className="truncate text-xs text-[var(--bm-text-muted)]">
              @{req.senderProfile.username} wants to connect
            </div>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <IconButton
            label="Decline"
            icon={X}
            size={15}
            disabled={actionBusy}
            loading={
              respondingRequest?.pairId === req.pairId &&
              respondingRequest.decision === "decline"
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
              respondingRequest?.pairId === req.pairId &&
              respondingRequest.decision === "accept"
            }
            onClick={() => void handleRespond(req.pairId, "accept")}
          />
        </div>
      </div>
    );
  }

  function renderOutgoingRow(req: (typeof filteredOutgoingRequests)[number]) {
    return (
      <div
        key={req.pairId}
        className="flex w-full items-center justify-between gap-3.5 p-4 text-left"
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <UserAvatar
            displayName={req.recipientProfile.displayName}
            avatarUrl={pictures.get(req.recipientProfile.uid)}
            size="md"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">
              {req.recipientProfile.displayName}
            </div>
            <div className="truncate text-xs text-[var(--bm-text-muted)]">
              @{req.recipientProfile.username}
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-[var(--bm-surface-subtle)] px-3 py-1 text-xs font-medium text-[var(--bm-text-muted)]">
          Pending
        </span>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter friends">
        {FRIEND_FILTER_OPTIONS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={friendFilter === tab.id}
            onClick={() => setFriendFilter(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              friendFilter === tab.id
                ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                : "border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-text-muted)]"
            }`}
          >
            <span>{tab.label}</span>
            {tab.id === "requests" && incomingRequests.length > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-[var(--bm-accent)] px-1 text-[10px] font-bold leading-4 text-[var(--bm-on-accent)]">
                {incomingRequests.length}
              </span>
            ) : null}
          </button>
        ))}
      </div>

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

      {visibleCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-center text-sm text-[var(--bm-text-muted)] space-y-2">
          <p>{getFriendEmptyMessage(friendFilter, hasSearch)}</p>
          {hasSearch ? (
            <button
              type="button"
              className="text-xs font-semibold text-[var(--bm-text)] underline cursor-pointer"
              onClick={() => setFriendSearch("")}
            >
              Clear search
            </button>
          ) : null}
        </div>
      ) : friendFilter === "friends" ? (
        friendSections === null ? (
          <nav aria-label="Friend list" className={listCardClass}>
            {filteredFriends.map(renderFriendRow)}
          </nav>
        ) : (
          <nav aria-label="Friend list" className="space-y-4">
            {renderSection("unsettled", "Unsettled", friendSections.unsettled.map(renderFriendRow))}
            {renderSection("settled", "Settled", friendSections.settled.map(renderFriendRow))}
          </nav>
        )
      ) : friendFilter === "guests" ? (
        guestSections === null ? (
          <nav aria-label="Friend list" className={listCardClass}>
            {filteredGuests.map(renderGuestRow)}
          </nav>
        ) : (
          <nav aria-label="Friend list" className="space-y-4">
            {renderSection("unsettled", "Unsettled", guestSections.unsettled.map(renderGuestRow))}
            {renderSection("settled", "Settled", guestSections.settled.map(renderGuestRow))}
          </nav>
        )
      ) : (
        <nav aria-label="Friend list" className="space-y-4">
          {renderSection("incoming", "Incoming", filteredIncomingRequests.map(renderIncomingRow))}
          {renderSection("outgoing", "Outgoing", filteredOutgoingRequests.map(renderOutgoingRow))}
        </nav>
      )}
    </>
  );
}
