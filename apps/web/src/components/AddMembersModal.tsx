import type { FriendshipRecord, GroupMemberInput, PublicProfile } from "@billmates/schemas";
import { UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Spinner } from "../common/ActionButton";
import { useBackDismiss } from "../common/useBackDismiss";
import { useEscapeKey } from "../common/useEscapeKey";
import { UserAvatar } from "../common/UserAvatar";
import { MemberCombobox } from "./MemberCombobox";

export interface StagedMember {
  readonly key: string;
  readonly label: string;
  readonly avatarUrl?: string | null;
  readonly kind: "user" | "guest";
  readonly payload: GroupMemberInput;
}

export interface AddMembersModalProps {
  open: boolean;
  groupName: string;
  currentUid: string;
  friends: readonly FriendshipRecord[];
  existingUids: ReadonlySet<string>;
  discoverProfile: (query: string) => Promise<{ profile: PublicProfile | null }>;
  onSendFriendRequest?: (profile: PublicProfile) => Promise<void>;
  onConfirmAdd: (members: readonly GroupMemberInput[]) => Promise<string | null>;
  onClose: () => void;
}

export function AddMembersModal({
  open,
  groupName,
  currentUid,
  friends,
  existingUids,
  discoverProfile,
  onSendFriendRequest,
  onConfirmAdd,
  onClose,
}: AddMembersModalProps) {
  const [stagedMembers, setStagedMembers] = useState<StagedMember[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStagedMembers([]);
    setError(null);
    setSubmitting(false);
    const frame = window.requestAnimationFrame(() => {
      document.getElementById("group-add-member-search")?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useBackDismiss(open, onClose, !submitting);
  useEscapeKey(open && !submitting, onClose, (event) => {
    const target = event.target as HTMLElement | null;
    return Boolean(target?.closest('[role="listbox"]'));
  });

  const combinedExistingUids = useMemo(() => {
    const uids = new Set(existingUids);
    for (const member of stagedMembers) {
      if (member.payload.kind === "user") {
        uids.add(member.payload.uid);
      }
    }
    return uids;
  }, [existingUids, stagedMembers]);

  if (!open) return null;

  function stageMember(member: GroupMemberInput, profile?: PublicProfile) {
    setError(null);
    setStagedMembers((prev) => {
      if (member.kind === "user") {
        const key = `user-${member.uid}`;
        if (prev.some((item) => item.key === key)) return prev;
        return [
          ...prev,
          {
            key,
            label: profile?.displayName ?? member.uid,
            avatarUrl: profile?.avatarUrl,
            kind: "user",
            payload: member,
          },
        ];
      }
      const normalized = member.displayName.trim().toLowerCase();
      if (!normalized) return prev;
      const key = `guest-${normalized}`;
      if (prev.some((item) => item.key === key)) return prev;
      return [
        ...prev,
        {
          key,
          label: member.displayName.trim(),
          kind: "guest",
          payload: { kind: "guest", displayName: member.displayName.trim() },
        },
      ];
    });
  }

  function removeStaged(key: string) {
    setError(null);
    setStagedMembers((prev) => prev.filter((item) => item.key !== key));
  }

  async function handleConfirm() {
    if (stagedMembers.length === 0 || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const failureMessage = await onConfirmAdd(stagedMembers.map((item) => item.payload));
      if (!failureMessage) {
        setStagedMembers([]);
        onClose();
        return;
      }
      setError(failureMessage);
    } finally {
      setSubmitting(false);
    }
  }

  const count = stagedMembers.length;
  const confirmLabel =
    count === 0 ? "Add" : count === 1 ? "Add 1 member" : `Add ${count} members`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-members-dialog-title"
        className="flex w-full max-w-md flex-col rounded-t-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-6 shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bm-surface-subtle)] text-[var(--bm-accent)]">
              <UserPlus size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="add-members-dialog-title" className="text-base font-bold">
                Add members
              </h2>
              <p className="truncate text-xs text-[var(--bm-text-muted)]">{groupName}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close add members dialog"
            disabled={submitting}
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="group-add-member-search" className="block text-xs font-semibold">
              Search friends or add a guest
            </label>
            <MemberCombobox
              id="group-add-member-search"
              label={`Search member to add to ${groupName}`}
              currentUid={currentUid}
              friends={friends}
              existingUids={combinedExistingUids}
              disabled={submitting}
              requireFriendship
              discoverProfile={discoverProfile}
              onSendFriendRequest={onSendFriendRequest}
              onSelectMember={(member, profile) => stageMember(member, profile)}
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--bm-text-muted)]">
              Selected{count > 0 ? ` (${count})` : ""}
            </p>
            {count > 0 ? (
              <ul
                aria-label="Selected members to add"
                className="flex max-h-40 flex-wrap gap-2 overflow-y-auto"
              >
                {stagedMembers.map((member) => (
                  <li
                    key={member.key}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] py-1 pl-1.5 pr-1 text-xs font-medium text-[var(--bm-text)]"
                  >
                    {member.kind === "user" ? (
                      <UserAvatar
                        displayName={member.label}
                        avatarUrl={member.avatarUrl}
                        size="xs"
                      />
                    ) : (
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]">
                        <UserPlus size={11} aria-hidden="true" />
                      </span>
                    )}
                    <span className="truncate">{member.label}</span>
                    {member.kind === "guest" ? (
                      <span className="shrink-0 text-[10px] font-normal text-[var(--bm-text-muted)]">
                        Guest
                      </span>
                    ) : null}
                    <button
                      type="button"
                      disabled={submitting}
                      aria-label={`Remove ${member.label}`}
                      onClick={() => removeStaged(member.key)}
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface)] hover:text-[var(--bm-text)] cursor-pointer disabled:opacity-50"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-[var(--bm-border)] px-3 py-3 text-xs text-[var(--bm-text-muted)]">
                Search above and click suggestions to select members to add.
              </p>
            )}
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs text-[var(--bm-negative)]"
            >
              {error}
            </div>
          ) : null}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-xl border border-[var(--bm-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={count === 0 || submitting}
            aria-busy={submitting || undefined}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--bm-accent)] px-4 py-2 text-sm font-semibold text-[var(--bm-on-accent)] hover:opacity-90 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? <Spinner size={14} /> : null}
            <span>{submitting ? "Adding…" : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
