import { QrCode } from "lucide-react";
import { ActionIcon } from "../common/ActionButton";
import { CopyableUrlField } from "../common/CopyableUrlField";
import { QrCodeSvg } from "../common/QrCodeSvg";
import { MemberCombobox } from "../components/MemberCombobox";
import type { FriendsPageModel } from "./useFriendsPageModel";

export function AddFriendForms({ model }: { model: FriendsPageModel }) {
  const {
    method,
    account,
    friends,
    discoverProfile,
    existingFriendUids,
    actionBusy,
    friendInviteUrl,
    setFriendInviteUrl,
    qrBusy,
    handleAddFriend,
    handleGenerateFriendQr,
  } = model;
  return (
    <>
      {method === "QR invite" && (
        <>
          {friendInviteUrl ? (
            <section
              aria-label="Friend QR invitation"
              className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 space-y-3"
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
                <QrCodeSvg
                  value={friendInviteUrl}
                  label="Friend invite QR code"
                  caption="Scan to connect on BillMates"
                />
                <CopyableUrlField
                  value={friendInviteUrl}
                  ariaLabel="Friend invitation URL"
                  copyLabel="Copy friend invitation URL"
                  copiedLabel="Friend invitation URL copied"
                  className="w-full min-w-0 flex-1"
                  inputClassName="text-xs"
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
          <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
            Enter the exact @username or exact email address to discover a new person. Typing a plain
            name lets you add someone as a guest without an account.
          </p>

          <div className="mt-4">
            <MemberCombobox
              id="friend-search"
              label="Search for a friend or guest"
              placeholder="Name, @username, or email"
              selfMessage="This is you."
              currentUid={account.uid}
              friends={friends}
              existingUids={existingFriendUids}
              busy={actionBusy}
              discoverProfile={discoverProfile}
              onSelectMember={(member) => handleAddFriend(member)}
            />
          </div>
        </section>
      )}
    </>
  );
}
