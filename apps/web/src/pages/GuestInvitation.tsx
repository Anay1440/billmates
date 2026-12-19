import { X } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import { useBackDismiss } from "../common/useBackDismiss";
import { useEscapeKey } from "../common/useEscapeKey";
import { QrCodeSvg } from "../common/QrCodeSvg";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function GuestInvitation({ model }: { model: GroupsPageModel }) {
  const {
    inviteGuestTarget,
    setInviteGuestTarget,
    inviteEmail,
    setInviteEmail,
    createdInviteUrl,
    inviteBusy,
    inviteError,
    handleCreateGuestInvite,
  } = model;
  useBackDismiss(Boolean(inviteGuestTarget), () => setInviteGuestTarget(null));
  useEscapeKey(Boolean(inviteGuestTarget), () => setInviteGuestTarget(null));
  if (!inviteGuestTarget) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          setInviteGuestTarget(null);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-guest-title"
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-6 shadow-xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 id="invite-guest-title" className="text-lg font-bold">
            Invite {inviteGuestTarget.displayName} to claim history
          </h2>
          <button
            type="button"
            aria-label="Close guest invitation"
            onClick={() => setInviteGuestTarget(null)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--bm-border)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <p className="text-xs text-[var(--bm-text-muted)]">
          Bind this single-use claim link to their email address. Only a verified account signed in with that
          exact email can claim it.
        </p>
        {inviteError ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs text-[var(--bm-negative)]"
          >
            {inviteError}
          </div>
        ) : null}
        {createdInviteUrl ? (
          <div className="space-y-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 text-center">
            <div className="flex justify-center">
              <QrCodeSvg
                value={createdInviteUrl}
                label={`QR invitation for ${inviteGuestTarget.displayName}`}
                caption={`Scan for ${inviteGuestTarget.displayName}`}
              />
            </div>
            <input
              type="text"
              readOnly
              aria-label="Guest invitation URL"
              value={createdInviteUrl}
              className="w-full rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1.5 text-xs"
            />
          </div>
        ) : (
          <form onSubmit={handleCreateGuestInvite} className="space-y-3">
            <div>
              <label
                htmlFor="guest-invite-email"
                className="block text-xs font-medium text-[var(--bm-text-muted)]"
              >
                Invited email address
              </label>
              <input
                autoComplete="off"
                id="guest-invite-email"
                type="search"
                inputMode="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="dev@example.com"
                className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInviteGuestTarget(null)}
                className="rounded-xl border border-[var(--bm-border)] px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={inviteBusy}
                aria-busy={inviteBusy || undefined}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: "var(--bm-accent)",
                  color: "var(--bm-on-accent)",
                }}
              >
                {inviteBusy ? <Spinner size={13} /> : null}
                <span>{inviteBusy ? "Creating…" : "Create invite link"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
