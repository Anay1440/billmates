import type { FriendshipRecord, GroupMemberInput, PublicProfile } from "@billmates/schemas";
import { Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Spinner } from "../common/ActionButton";
import { useDebouncedValue } from "../common/useDebouncedValue";
import { formatFirebaseError } from "../context/AuthContext";
import {
  acceptedFriendProfiles,
  filterFriendProfiles,
  friendStatusForUid,
  guestDisplayNameFromQuery,
  MEMBER_SEARCH_DEBOUNCE_MS,
  shouldLookupProfile,
} from "../utils/memberSearch";
import { MemberComboboxList, type ComboboxOption } from "./MemberComboboxList";

export interface MemberComboboxProps {
  id?: string;
  label?: string;
  placeholder?: string;
  selfMessage?: string;
  alreadyAddedLabel?: string;
  currentUid: string;
  friends: readonly FriendshipRecord[];
  existingUids: ReadonlySet<string>;
  busy?: boolean;
  disabled?: boolean;
  requireFriendship?: boolean;
  discoverProfile: (query: string) => Promise<{ profile: PublicProfile | null }>;
  onSelectMember: (member: GroupMemberInput, profile?: PublicProfile) => Promise<void> | void;
  onSendFriendRequest?: (profile: PublicProfile) => Promise<void> | void;
}

export function MemberCombobox({
  id,
  label = "Add member",
  placeholder = "Name, @username, or email",
  selfMessage = "You are already included in this group.",
  alreadyAddedLabel = "Already added",
  currentUid,
  friends,
  existingUids,
  busy = false,
  disabled = false,
  requireFriendship = false,
  discoverProfile,
  onSelectMember,
  onSendFriendRequest,
}: MemberComboboxProps) {
  const generatedId = useId();
  const inputId = id ?? `${generatedId}-input`;
  const listboxId = `${generatedId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteProfile, setRemoteProfile] = useState<PublicProfile | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupDoneQuery, setLookupDoneQuery] = useState<string | null>(null);
  const [sendingRequest, setSendingRequest] = useState(false);
  const [sentRequestUid, setSentRequestUid] = useState<string | null>(null);
  const [sendRequestError, setSendRequestError] = useState<string | null>(null);

  const trimmed = query.trim();
  const debouncedQuery = useDebouncedValue(trimmed, MEMBER_SEARCH_DEBOUNCE_MS);
  const canLookup = shouldLookupProfile(trimmed);
  const isWaitingDebounce = canLookup && trimmed !== debouncedQuery;

  const friendProfiles = useMemo(
    () => acceptedFriendProfiles(friends, currentUid),
    [friends, currentUid],
  );
  const matchedFriends = useMemo(
    () => filterFriendProfiles(friendProfiles, trimmed, existingUids),
    [friendProfiles, trimmed, existingUids],
  );

  useEffect(() => {
    const seq = ++requestSeqRef.current;
    if (!shouldLookupProfile(debouncedQuery)) {
      setRemoteProfile(null);
      setLookupBusy(false);
      setLookupError(null);
      setLookupDoneQuery(null);
      return;
    }

    let cancelled = false;
    setLookupBusy(true);
    setLookupError(null);

    void discoverProfile(debouncedQuery)
      .then(({ profile }) => {
        if (cancelled || requestSeqRef.current !== seq) return;
        setRemoteProfile(profile);
        setLookupDoneQuery(debouncedQuery);
      })
      .catch((err) => {
        if (cancelled || requestSeqRef.current !== seq) return;
        setRemoteProfile(null);
        setLookupDoneQuery(debouncedQuery);
        setLookupError(formatFirebaseError(err));
      })
      .finally(() => {
        if (cancelled || requestSeqRef.current !== seq) return;
        setLookupBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, discoverProfile]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (target && containerRef.current && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, []);

  const guestName = guestDisplayNameFromQuery(trimmed);
  const remoteMatchesCurrent =
    lookupDoneQuery === debouncedQuery && debouncedQuery === trimmed ? remoteProfile : null;
  const remoteIsSelf = remoteMatchesCurrent?.uid === currentUid;
  const remoteAlreadyAdded =
    remoteMatchesCurrent != null && !remoteIsSelf && existingUids.has(remoteMatchesCurrent.uid);
  const rawFriendStatus = remoteMatchesCurrent
    ? friendStatusForUid(friends, currentUid, remoteMatchesCurrent.uid)
    : "none";
  const remoteFriendStatus =
    remoteMatchesCurrent && sentRequestUid === remoteMatchesCurrent.uid && rawFriendStatus === "none"
      ? "pending_outgoing"
      : rawFriendStatus;
  const remoteRequiresFriend =
    requireFriendship &&
    remoteMatchesCurrent != null &&
    !remoteIsSelf &&
    !remoteAlreadyAdded &&
    remoteFriendStatus !== "accepted";

  const options = useMemo<ComboboxOption[]>(() => {
    const list: ComboboxOption[] = [];
    const seenUids = new Set<string>();

    for (const profile of matchedFriends) {
      seenUids.add(profile.uid);
      list.push({ kind: "user", id: `${listboxId}-u-${profile.uid}`, profile, source: "friend" });
    }
    if (
      remoteMatchesCurrent &&
      !remoteIsSelf &&
      !remoteAlreadyAdded &&
      !remoteRequiresFriend &&
      !seenUids.has(remoteMatchesCurrent.uid)
    ) {
      list.push({
        kind: "user",
        id: `${listboxId}-u-${remoteMatchesCurrent.uid}`,
        profile: remoteMatchesCurrent,
        source: "search",
      });
    }
    if (guestName) {
      list.push({ kind: "guest", id: `${listboxId}-guest`, displayName: guestName });
    }
    return list;
  }, [listboxId, matchedFriends, remoteMatchesCurrent, remoteIsSelf, remoteAlreadyAdded, remoteRequiresFriend, guestName]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed, options.length]);

  async function selectOption(option: ComboboxOption) {
    if (busy || disabled) return;
    setOpen(false);
    setQuery("");
    setRemoteProfile(null);
    setLookupError(null);
    setLookupDoneQuery(null);
    if (option.kind === "user") {
      await onSelectMember({ kind: "user", uid: option.profile.uid }, option.profile);
    } else {
      await onSelectMember({ kind: "guest", displayName: option.displayName });
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (options.length > 0) setActiveIndex((prev) => (prev + 1) % options.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (options.length > 0) setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      return;
    }
    if (event.key === "Enter") {
      if (open && options[activeIndex]) {
        event.preventDefault();
        void selectOption(options[activeIndex]);
      } else if (trimmed) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }

  async function handleSendRequest(profile: PublicProfile) {
    if (!onSendFriendRequest || sendingRequest) return;
    setSendRequestError(null);
    setSendingRequest(true);
    try {
      await onSendFriendRequest(profile);
      setSentRequestUid(profile.uid);
    } catch (err) {
      setSendRequestError(formatFirebaseError(err));
    } finally {
      setSendingRequest(false);
    }
  }

  const searching = lookupBusy || isWaitingDebounce;
  const activeOptionId = open && options[activeIndex] ? options[activeIndex].id : undefined;

  return (
    <div ref={containerRef} className="relative">
      <div className="bm-combobox flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 has-[:disabled]:opacity-55">
        <Search
          size={15}
          aria-hidden="true"
          className="shrink-0 text-[var(--bm-text-muted)]"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          role="combobox"
          autoComplete="off"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          disabled={disabled || busy}
          value={query}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 bg-transparent py-2 text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)]"
        />
        {searching || busy ? (
          <span className="flex shrink-0 items-center text-[var(--bm-text-muted)]" aria-hidden="true">
            <Spinner size={14} />
          </span>
        ) : query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              setRemoteProfile(null);
              setLookupError(null);
              setLookupDoneQuery(null);
              inputRef.current?.focus();
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-text)] cursor-pointer"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>

      {open && trimmed ? (
        <MemberComboboxList
          listboxId={listboxId}
          label={label}
          options={options}
          activeIndex={activeIndex}
          searching={searching}
          lookupError={lookupError}
          selfMessage={selfMessage}
          alreadyAddedLabel={alreadyAddedLabel}
          remoteIsSelf={remoteIsSelf}
          remoteAlreadyAdded={remoteAlreadyAdded}
          remoteProfile={remoteMatchesCurrent}
          remoteRequiresFriend={remoteRequiresFriend}
          remoteFriendStatus={remoteFriendStatus}
          sendingRequest={sendingRequest}
          sendRequestError={sendRequestError}
          onSendFriendRequest={onSendFriendRequest ? (p) => void handleSendRequest(p) : undefined}
          onHighlight={setActiveIndex}
          onSelect={(option) => void selectOption(option)}
        />
      ) : null}
    </div>
  );
}
