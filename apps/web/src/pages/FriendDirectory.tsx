import { Banknote, Check, Mail, Plus, UserMinus, X } from "lucide-react";
import { IconButton } from "../common/ActionButton";
import { UserAvatar } from "../common/UserAvatar";
import type { FriendsPageModel } from "./useFriendsPageModel";

export function FriendDirectory({ model }: { model: FriendsPageModel }) {
  const {
    account,
    openAddExpense,
    actionBusy,
    respondingRequest,
    setInviteGuest,
    setInviteEmail,
    setGuestInviteUrl,
    setGuestInviteError,
    setSettleTarget,
    setRemoveTarget,
    setRemoveError,
    handleRespond,
    acceptedFriends,
    incomingRequests,
    outgoingRequests,
    pictures,
    unclaimedGuests,
    renderFriendBalances,
  } = model;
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
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 space-y-3"
      >
        <h2 id="friends-list-heading" className="text-base font-bold">
          Your friends ({acceptedFriends.length})
        </h2>
        {acceptedFriends.length === 0 ? (
          <p className="text-xs text-[var(--bm-text-muted)]">
            No friends yet. Choose Add friend to send a request or share an invite.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--bm-border)]">
            {acceptedFriends.map((f) => {
              const other = f.senderUid === account.uid ? f.recipientProfile : f.senderProfile;
              return (
                <li key={f.pairId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <UserAvatar
                      displayName={other.displayName}
                      avatarUrl={pictures.get(other.uid)}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold">{other.displayName}</div>
                      <div className="text-xs text-[var(--bm-text-muted)]">@{other.username}</div>
                      <div className="mt-0.5">{renderFriendBalances(other.uid)}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <IconButton
                      label="Add expense"
                      icon={Plus}
                      size={15}
                      onClick={(event) =>
                        openAddExpense({
                          scopeType: "standalone",
                          counterpartyId: other.uid,
                          trigger: event.currentTarget,
                        })
                      }
                    />
                    <IconButton
                      label="Settle"
                      icon={Banknote}
                      size={15}
                      onClick={() =>
                        setSettleTarget({
                          title: `Standalone repayment with ${other.displayName}`,
                          people: [
                            {
                              personId: account.uid,
                              uid: account.uid,
                              displayName: account.displayName,
                            },
                            {
                              personId: other.uid,
                              uid: other.uid,
                              displayName: other.displayName,
                            },
                          ],
                        })
                      }
                    />
                    <IconButton
                      label={`Remove ${other.displayName}`}
                      icon={UserMinus}
                      size={15}
                      variant="danger"
                      onClick={() => {
                        setRemoveError(null);
                        setRemoveTarget({
                          pairId: f.pairId,
                          displayName: other.displayName,
                        });
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {unclaimedGuests.length > 0 && (
        <>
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
        </>
      )}
    </>
  );
}
