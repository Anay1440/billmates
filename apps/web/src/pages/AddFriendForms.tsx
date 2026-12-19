import { QrCode, Search, Shield, UserPlus } from "lucide-react";
import { ActionIcon, IconButton, Spinner } from "../common/ActionButton";
import { QrCodeSvg } from "../common/QrCodeSvg";
import { UserAvatar } from "../common/UserAvatar";
import type { FriendsPageModel } from "./useFriendsPageModel";

export function AddFriendForms({ model }: { model: FriendsPageModel }) {
  const {
    method,
    account,
    queryText,
    setQueryText,
    loading,
    searched,
    result,
    actionBusy,
    friendInviteUrl,
    setFriendInviteUrl,
    qrBusy,
    newGuestName,
    setNewGuestName,
    guestBusy,
    handleSearch,
    handleSendRequest,
    handleGenerateFriendQr,
    handleCreateGuest,
  } = model;
  return (
    <>
      {method === "QR invite" && (
        <>
          {friendInviteUrl ? (
            <section
              aria-label="Friend QR invitation"
              className="rounded-2xl border border-[var(--bm-accent)] bg-[var(--bm-surface)] p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Shareable friend invite & QR</h2>
                <button
                  type="button"
                  onClick={() => setFriendInviteUrl(null)}
                  className="text-xs text-[var(--bm-text-muted)] hover:text-[var(--bm-text)] cursor-pointer"
                >
                  Close
                </button>
              </div>
              <p className="text-xs text-[var(--bm-text-muted)]">
                Scanning this QR code creates a pending friend request that you confirm before connecting.
                Friend links never grant guest history.
              </p>
              <div className="flex flex-col items-center gap-3 sm:flex-row">
                <QrCodeSvg value={friendInviteUrl} label="Friend invite QR code" />
                <input
                  type="text"
                  readOnly
                  aria-label="Friend invitation URL"
                  value={friendInviteUrl}
                  className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs"
                />
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 space-y-4">
              <h2 className="font-bold">Invite by link or QR code</h2>
              <p className="text-sm text-[var(--bm-text-muted)]">
                Create an invitation to share in person or send in a message.
              </p>
              <button
                type="button"
                disabled={qrBusy}
                aria-busy={qrBusy || undefined}
                onClick={() => void handleGenerateFriendQr()}
                className="bm-primary disabled:opacity-50"
              >
                <ActionIcon icon={QrCode} loading={qrBusy} size={15} />
                <span>{qrBusy ? "Generating…" : "Friend QR invite"}</span>
              </button>
            </section>
          )}
        </>
      )}
      {method === "Search" && (
        <section
          aria-labelledby="discover-heading"
          className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
        >
          <h2 id="discover-heading" className="text-base font-bold">
            Profile discovery
          </h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--bm-text-muted)]">
            <Shield size={14} aria-hidden="true" />
            <span>
              Discovery reveals only display name, username and avatar. Email addresses and ledger history
              stay private.
            </span>
          </p>

          <form onSubmit={handleSearch} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="discover-query" className="sr-only">
              Username or exact email
            </label>
            <input
              autoComplete="off"
              id="discover-query"
              type="text"
              value={queryText}
              onChange={(event) => setQueryText(event.target.value)}
              placeholder="Enter @username or exact email"
              className="flex-1 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-sm"
            />
            <IconButton
              type="submit"
              label="Find profile"
              icon={Search}
              size={16}
              variant="primary"
              loading={loading}
              className="h-[42px] w-[42px] self-end sm:self-auto"
            />
          </form>

          {searched ? (
            <div className="mt-4">
              {result ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-4">
                  <div className="flex items-center gap-3">
                    <UserAvatar displayName={result.displayName} avatarUrl={result.avatarUrl} size="md" />
                    <div>
                      <div className="text-sm font-bold">{result.displayName}</div>
                      <div className="text-xs text-[var(--bm-text-muted)]">@{result.username}</div>
                    </div>
                  </div>
                  {result.uid !== account.uid ? (
                    <IconButton
                      label="Send friend request"
                      icon={UserPlus}
                      size={15}
                      variant="primary"
                      loading={actionBusy}
                      onClick={() => void handleSendRequest(result.uid)}
                    />
                  ) : (
                    <span className="rounded-full bg-[var(--bm-surface)] px-3 py-1 text-xs font-medium text-[var(--bm-text-muted)]">
                      This is you
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[var(--bm-text-muted)]">
                  No verified BillMates profile matched that username or exact email.
                </p>
              )}
            </div>
          ) : null}
        </section>
      )}
      {method === "Guest" && (
        <section
          aria-labelledby="guests-heading"
          className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 space-y-4"
        >
          <div>
            <h2 id="guests-heading" className="text-base font-bold">
              Add a guest
            </h2>
            <p className="text-xs text-[var(--bm-text-muted)]">
              Add guests without an account and invite them to claim their history later with a verified
              email.
            </p>
          </div>

          <form onSubmit={handleCreateGuest} className="flex gap-2">
            <input
              autoComplete="off"
              type="text"
              aria-label="New guest display name"
              value={newGuestName}
              onChange={(e) => setNewGuestName(e.target.value)}
              placeholder="Guest display name (e.g. Dev)"
              className="min-w-0 flex-1 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={guestBusy || !newGuestName.trim()}
              aria-busy={guestBusy || undefined}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] shrink-0 px-4 py-2 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
            >
              {guestBusy ? <Spinner size={13} /> : null}
              <span>{guestBusy ? "Adding…" : "Add guest"}</span>
            </button>
          </form>
        </section>
      )}
    </>
  );
}
