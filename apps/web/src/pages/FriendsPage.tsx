import { ArrowLeft, UserPlus, X } from "lucide-react";
import { Link, useParams } from "react-router";
import { Spinner } from "../common/ActionButton";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { CopyableUrlField } from "../common/CopyableUrlField";
import { useBackDismiss } from "../common/useBackDismiss";
import { useEscapeKey } from "../common/useEscapeKey";
import { QrCodeSvg } from "../common/QrCodeSvg";
import { SettleModal } from "../components/SettleModal";
import { AddFriendForms } from "./AddFriendForms";
import { FriendDirectory } from "./FriendDirectory";
import { FriendLedger } from "./FriendLedger";
import { useFriendsPageModel } from "./useFriendsPageModel";

export function FriendsPage({
  adding = false,
  settings = false,
  settingsSection = "settings",
}: {
  adding?: boolean;
  settings?: boolean;
  settingsSection?: "settings" | "recurring";
}) {
  const { friendUid } = useParams();
  return (
    <FriendsRoute
      key={adding ? "add" : (friendUid ?? "directory")}
      adding={adding}
      settings={adding ? false : settings}
      settingsSection={adding ? "settings" : settingsSection}
      friendUid={adding ? undefined : friendUid}
    />
  );
}

function FriendsRoute(
  props: Parameters<typeof useFriendsPageModel>[0] & {
    settings?: boolean;
    settingsSection?: "settings" | "recurring";
  },
) {
  const settingsOpen = Boolean(props.settings && props.friendUid);
  const settingsSection = settingsOpen ? (props.settingsSection ?? "settings") : "settings";
  const model = useFriendsPageModel(props);
  const {
    adding,
    friendUid,
    selectedFriendship,
    method,
    setMethod,
    account,
    error,
    setError,
    guestBusy,
    inviteGuest,
    setInviteGuest,
    inviteEmail,
    setInviteEmail,
    guestInviteUrl,
    guestInviteError,
    settleTarget,
    setSettleTarget,
    removeTarget,
    setRemoveTarget,
    removeBusy,
    removeError,
    setRemoveError,
    handleConfirmRemove,
    handleCreateGuestInvite,
  } = model;
  useBackDismiss(Boolean(inviteGuest), () => setInviteGuest(null));
  useEscapeKey(Boolean(inviteGuest), () => setInviteGuest(null));
  const selectedFriend = selectedFriendship
    ? selectedFriendship.senderUid === account.uid
      ? selectedFriendship.recipientProfile
      : selectedFriendship.senderProfile
    : null;
  return (
    <div className={adding ? "mx-auto max-w-xl space-y-4" : "space-y-5"}>
      {(adding || friendUid) && (
        <Link
          className="bm-back"
          to={
            settingsOpen && settingsSection === "recurring" && friendUid
              ? `/app/friends/${friendUid}/settings`
              : settingsOpen && friendUid
                ? `/app/friends/${friendUid}`
                : "/app/friends"
          }
        >
          <ArrowLeft size={16} />
          {settingsOpen && settingsSection === "recurring"
            ? "Back to friend settings"
            : settingsOpen
              ? "Back to friend"
              : "All friends"}
        </Link>
      )}
      {!friendUid && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{adding ? "Add friend" : "Friends"}</h1>

          {!adding && (
            <Link className="bm-primary" to="/app/friends/add">
              <UserPlus size={17} />
              Add friend
            </Link>
          )}
        </div>
      )}

      {adding && (
        <div
          role="group"
          aria-label="How to add a friend"
          className="grid grid-cols-2 rounded-xl bg-[var(--bm-surface-subtle)] p-1"
        >
          {(["Search", "QR invite"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={method === option}
              onClick={() => {
                setMethod(option);
                setError(null);
              }}
              className="min-h-11 cursor-pointer rounded-lg text-sm font-semibold text-[var(--bm-text-muted)] aria-pressed:bg-[var(--bm-surface)] aria-pressed:text-[var(--bm-text)] aria-pressed:shadow-sm"
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
        >
          {error}
        </div>
      ) : null}

      {adding ? (
        <AddFriendForms model={model} />
      ) : friendUid ? (
        selectedFriendship && selectedFriend ? (
          <FriendLedger
            model={model}
            pairId={selectedFriendship.pairId}
            friend={selectedFriend}
            settingsOpen={settingsOpen}
            settingsSection={settingsSection}
          />
        ) : (
          <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 text-sm text-[var(--bm-text-muted)]">
            Friend not found or no longer in your friends list.
          </div>
        )
      ) : (
        <FriendDirectory model={model} />
      )}

      {inviteGuest ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setInviteGuest(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-claim-invite-title"
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="guest-claim-invite-title" className="text-base font-bold">
                Invite {inviteGuest.displayName} to claim history
              </h2>
              <button
                type="button"
                aria-label="Close invite dialog"
                onClick={() => setInviteGuest(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--bm-border)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            {guestInviteError ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs text-[var(--bm-negative)]"
              >
                {guestInviteError}
              </div>
            ) : null}
            {guestInviteUrl ? (
              <div className="space-y-3 text-center">
                <div className="flex justify-center">
                  <QrCodeSvg
                    value={guestInviteUrl}
                    caption="Scan to claim guest history"
                  />
                </div>
                <CopyableUrlField
                  value={guestInviteUrl}
                  ariaLabel="Guest invitation URL"
                  copyLabel="Copy guest invitation URL"
                  copiedLabel="Guest invitation URL copied"
                  className="w-full text-left"
                  inputClassName="text-xs"
                />
              </div>
            ) : (
              <form onSubmit={handleCreateGuestInvite} className="space-y-3">
                <input
                  autoComplete="off"
                  type="search"
                  inputMode="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Guest's verified email address"
                  className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setInviteGuest(null)}
                    className="rounded-xl border border-[var(--bm-border)] px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={guestBusy}
                    aria-busy={guestBusy || undefined}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--bm-accent)",
                      color: "var(--bm-on-accent)",
                    }}
                  >
                    {guestBusy ? <Spinner size={13} /> : null}
                    <span>{guestBusy ? "Creating…" : "Create claim link"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}

      {settleTarget ? (
        <SettleModal
          open={true}
          scopeType="standalone"
          scopeTitle={settleTarget.title}
          accountUid={account.uid}
          claimedGuestIds={account.claimedGuestIds}
          people={settleTarget.people}
          defaultCurrency={account.defaultCurrency}
          suggestions={settleTarget.suggestions}
          onClose={() => setSettleTarget(null)}
          onSettled={() => undefined}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={
          removeTarget
            ? `Remove ${removeTarget.displayName}?`
            : "Remove?"
        }
        description={
          removeTarget
            ? removeTarget.kind === "guest"
              ? `${removeTarget.displayName} will be removed from your guests list. Any pending claim invites will be revoked. Shared expenses, groups, and balances stay intact.`
              : `${removeTarget.displayName} will be removed from your friends list. Shared expenses, groups, and balances stay intact.`
            : ""
        }
        confirmLabel={
          removeTarget?.kind === "guest" ? "Remove guest" : "Remove friend"
        }
        busy={removeBusy}
        error={removeError}
        onConfirm={() => void handleConfirmRemove()}
        onCancel={() => {
          if (!removeBusy) {
            setRemoveTarget(null);
            setRemoveError(null);
          }
        }}
      />
    </div>
  );
}
