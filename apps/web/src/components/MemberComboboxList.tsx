import type { PublicProfile } from "@billmates/schemas";
import { UserPlus } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import { UserAvatar } from "../common/UserAvatar";
import type { RemoteFriendStatus } from "../utils/memberSearch";

export type ComboboxOption =
  | { kind: "user"; id: string; profile: PublicProfile; source: "friend" | "search" }
  | { kind: "guest"; id: string; displayName: string };

interface MemberComboboxListProps {
  listboxId: string;
  label: string;
  options: readonly ComboboxOption[];
  activeIndex: number;
  searching: boolean;
  lookupError: string | null;
  selfMessage: string;
  alreadyAddedLabel: string;
  remoteIsSelf: boolean;
  remoteAlreadyAdded: boolean;
  remoteProfile: PublicProfile | null;
  remoteRequiresFriend?: boolean;
  remoteFriendStatus?: RemoteFriendStatus;
  sendingRequest?: boolean;
  sendRequestError?: string | null;
  onSendFriendRequest?: (profile: PublicProfile) => void;
  onHighlight: (index: number) => void;
  onSelect: (option: ComboboxOption) => void;
}

export function MemberComboboxList({
  listboxId,
  label,
  options,
  activeIndex,
  searching,
  lookupError,
  selfMessage,
  alreadyAddedLabel,
  remoteIsSelf,
  remoteAlreadyAdded,
  remoteProfile,
  remoteRequiresFriend = false,
  remoteFriendStatus = "none",
  sendingRequest = false,
  sendRequestError = null,
  onSendFriendRequest,
  onHighlight,
  onSelect,
}: MemberComboboxListProps) {
  const userOptions = options.filter(
    (o): o is Extract<ComboboxOption, { kind: "user" }> => o.kind === "user",
  );
  const guestOption = options.find(
    (o): o is Extract<ComboboxOption, { kind: "guest" }> => o.kind === "guest",
  );

  return (
    <div
      id={listboxId}
      role="listbox"
      aria-label={label}
      className="bm-popup absolute left-0 right-0 z-50 mt-1.5 max-h-72 overflow-y-auto overscroll-contain p-1"
    >
      {userOptions.map((option) => {
        const index = options.indexOf(option);
        const active = index === activeIndex;
        return (
          <button
            key={option.id}
            id={option.id}
            type="button"
            role="option"
            aria-selected={active}
            data-highlighted={active ? "" : undefined}
            onMouseEnter={() => onHighlight(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(option)}
            className="bm-option w-full min-h-[44px] justify-start text-left"
          >
            <UserAvatar
              displayName={option.profile.displayName}
              avatarUrl={option.profile.avatarUrl}
              size="sm"
            />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-semibold">{option.profile.displayName}</span>{" "}
              <span className="text-xs text-[var(--bm-text-muted)]">@{option.profile.username}</span>
            </span>
            {option.source === "friend" ? (
              <span className="shrink-0 rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--bm-text-muted)]">
                Friend
              </span>
            ) : null}
          </button>
        );
      })}

      {remoteAlreadyAdded && remoteProfile ? (
        <div className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs text-[var(--bm-text-muted)]">
          <UserAvatar
            displayName={remoteProfile.displayName}
            avatarUrl={remoteProfile.avatarUrl}
            size="sm"
          />
          <span className="min-w-0 flex-1 truncate">
            <strong className="text-[var(--bm-text)]">{remoteProfile.displayName}</strong>{" "}
            @{remoteProfile.username}
          </span>
          <span className="shrink-0 rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[10px] font-semibold">
            {alreadyAddedLabel}
          </span>
        </div>
      ) : null}

      {remoteIsSelf && userOptions.length === 0 ? (
        remoteProfile ? (
          <div className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs text-[var(--bm-text-muted)]">
            <UserAvatar
              displayName={remoteProfile.displayName}
              avatarUrl={remoteProfile.avatarUrl}
              size="sm"
            />
            <span className="min-w-0 flex-1 truncate">
              <strong className="text-[var(--bm-text)]">{remoteProfile.displayName}</strong>{" "}
              @{remoteProfile.username}
            </span>
            <span className="shrink-0 rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[10px] font-semibold">
              This is you
            </span>
          </div>
        ) : (
          <p className="px-3 py-2 text-xs text-[var(--bm-text-muted)]">{selfMessage}</p>
        )
      ) : null}

      {searching && userOptions.length === 0 ? (
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-[var(--bm-text-muted)]">
          <Spinner size={12} />
          <span>Searching users…</span>
        </div>
      ) : null}

      {lookupError && userOptions.length === 0 ? (
        <p className="px-3 py-2 text-xs text-[var(--bm-negative)]">{lookupError}</p>
      ) : null}

      {remoteRequiresFriend && remoteProfile ? (
        <div className="space-y-2 rounded-lg px-3 py-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <UserAvatar
              displayName={remoteProfile.displayName}
              avatarUrl={remoteProfile.avatarUrl}
              size="sm"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-[var(--bm-text)]">
                {remoteProfile.displayName}{" "}
                <span className="font-normal text-[var(--bm-text-muted)]">
                  @{remoteProfile.username}
                </span>
              </span>
              <span className="block text-[var(--bm-text-muted)]">
                {remoteFriendStatus === "pending_outgoing"
                  ? "Friend request sent. Wait for them to accept before adding them."
                  : remoteFriendStatus === "pending_incoming"
                    ? "You have a friend request from this person. Accept it in Friends first."
                    : "You need to be friends with this person before adding them to a group."}
              </span>
            </span>
          </div>
          {sendRequestError ? (
            <p role="alert" className="text-[var(--bm-negative)]">
              {sendRequestError}
            </p>
          ) : null}
          {remoteFriendStatus === "pending_outgoing" ? (
            <span className="inline-flex rounded-full bg-[var(--bm-surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bm-text-muted)]">
              Request pending
            </span>
          ) : remoteFriendStatus === "none" && onSendFriendRequest ? (
            <button
              type="button"
              disabled={sendingRequest}
              aria-busy={sendingRequest || undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSendFriendRequest(remoteProfile)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--bm-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--bm-accent)] hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {sendingRequest ? <Spinner size={12} /> : <UserPlus size={13} />}
              <span>{sendingRequest ? "Sending…" : "Send friend request"}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {!searching &&
      !lookupError &&
      !remoteIsSelf &&
      !remoteAlreadyAdded &&
      !remoteRequiresFriend &&
      userOptions.length === 0 ? (
        <p className="px-3 py-2 text-xs text-[var(--bm-text-muted)]">
          No matching registered user found.
        </p>
      ) : null}

      {guestOption ? (
        <div
          className={
            userOptions.length > 0 || searching ? "mt-1 border-t border-[var(--bm-border)] pt-1" : ""
          }
        >
          {(() => {
            const index = options.indexOf(guestOption);
            const active = index === activeIndex;
            return (
              <button
                key={guestOption.id}
                id={guestOption.id}
                type="button"
                role="option"
                aria-selected={active}
                data-highlighted={active ? "" : undefined}
                onMouseEnter={() => onHighlight(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onSelect(guestOption)}
                className="bm-option w-full min-h-[44px] justify-start text-left"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]">
                  <UserPlus size={14} />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  Add <strong className="font-semibold">&ldquo;{guestOption.displayName}&rdquo;</strong> as
                  guest
                </span>
              </button>
            );
          })()}
        </div>
      ) : null}
    </div>
  );
}
