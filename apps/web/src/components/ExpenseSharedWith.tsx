import { Check, Search, User, Users, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { formatSelectedFriendSummary } from "./ExpenseFriendsPicker";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

interface SharedWithOption {
  readonly value: string;
  readonly label: string;
  readonly searchText: string;
  readonly section: "Groups" | "Friends" | "Other";
  readonly icon: ReactNode;
  readonly selected: boolean;
}

export function formatSharedWithSummary(
  state: Pick<
    AddExpenseSheetModel,
    "scopeType" | "groups" | "selectedGroupId" | "standalonePool" | "selectedFriendIds" | "isMe"
  >,
): string {
  const { scopeType, groups, selectedGroupId, standalonePool, selectedFriendIds, isMe } = state;
  if (scopeType === "group") {
    const group = groups.find((g) => g.groupId === selectedGroupId);
    return group ? group.name + (group.archived ? " (archived)" : "") : "Choose group";
  }
  if (scopeType === "personal") return "Personal";
  const availableFriends = standalonePool.filter((person) => !isMe(person.personId));
  const selectedNames = availableFriends
    .filter((person) => selectedFriendIds.includes(person.personId))
    .map((person) => person.displayName);
  return (
    formatSelectedFriendSummary(
      selectedNames,
      availableFriends.map((person) => person.displayName),
    ) || "Choose friends"
  );
}

export function ExpenseSharedWith({ model }: { model: AddExpenseSheetModel }) {
  const {
    accountUid,
    groups,
    onClose,
    showPanel,
    scopeType,
    setScopeType,
    selectedGroupId,
    setSelectedGroupId,
    setParticipantIds,
    setStandaloneFriendIds,
    standalonePool,
    selectedFriendIds,
    hasMultipleStandaloneFriends,
    toggleStandaloneFriend,
    personPicture,
    isMe,
    resetSplit,
  } = model;

  const [query, setQuery] = useState("");

  const availableFriends = useMemo(
    () => standalonePool.filter((person) => !isMe(person.personId)),
    [standalonePool, isMe],
  );

  const options = useMemo<SharedWithOption[]>(() => {
    const groupOptions: SharedWithOption[] = groups.map((group) => ({
      value: `group:${group.groupId}`,
      label: group.name + (group.archived ? " (archived)" : ""),
      searchText: `Group ${group.name}`,
      section: "Groups",
      icon: <Users size={16} className="shrink-0 text-[var(--bm-text-muted)]" />,
      selected: scopeType === "group" && selectedGroupId === group.groupId,
    }));

    const friendOptions: SharedWithOption[] = availableFriends.map((person) => ({
      value: `friend:${person.personId}`,
      label: person.displayName,
      searchText: `Friend ${person.displayName}`,
      section: "Friends",
      icon: personPicture(person),
      selected: scopeType === "standalone" && selectedFriendIds.includes(person.personId),
    }));

    const personalOption: SharedWithOption = {
      value: "personal",
      label: "Personal",
      searchText: "Personal just you private",
      section: "Other",
      icon: <User size={16} className="shrink-0 text-[var(--bm-text-muted)]" />,
      selected: scopeType === "personal",
    };

    return [...groupOptions, ...friendOptions, personalOption];
  }, [groups, availableFriends, personPicture, scopeType, selectedGroupId, selectedFriendIds]);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return options;
    return options.filter((opt) => {
      const haystack = `${opt.label} ${opt.searchText}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [options, query]);

  function handleSelect(value: string) {
    if (value.startsWith("friend:")) {
      const friendId = value.slice("friend:".length);
      if (scopeType !== "standalone") {
        resetSplit();
        model.setDestinationChanged(true);
        setScopeType("standalone");
        setStandaloneFriendIds([friendId]);
        setParticipantIds([accountUid, friendId]);
        return;
      }
      toggleStandaloneFriend(friendId);
      return;
    }

    const nextScope = value === "personal" ? "personal" : "group";
    if (nextScope !== scopeType || (nextScope === "group" && selectedGroupId !== value.slice(6))) {
      resetSplit();
      model.setDestinationChanged(true);
      setScopeType(nextScope);
      if (nextScope === "group") {
        setSelectedGroupId(value.slice(6));
        model.setMembersLoading(true);
        setParticipantIds([]);
        setStandaloneFriendIds([]);
      } else {
        setParticipantIds([accountUid]);
        setStandaloneFriendIds([]);
      }
    }
    showPanel("Expense");
  }

  return (
    <div className="space-y-3">
      <div className="bm-input-shell flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3">
        <Search size={15} aria-hidden="true" className="shrink-0 text-[var(--bm-text-muted)]" />
        <input
          type="search"
          aria-label="Search groups, friends, or personal"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search groups, friends, or personal"
          className="min-w-0 flex-1 bg-transparent py-2 text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)]"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-text)] cursor-pointer"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>

      {scopeType === "standalone" && selectedFriendIds.length === 0 ? (
        <p className="text-xs text-[var(--bm-text-muted)]">
          Select one or more friends to split this expense with.
        </p>
      ) : scopeType === "standalone" && hasMultipleStandaloneFriends ? (
        <p className="text-xs text-[var(--bm-text-muted)]">
          Added to each friend&apos;s individual ledger. You must be the payer when splitting with multiple friends.
        </p>
      ) : null}

      <div role="listbox" aria-label="With" className="space-y-1">
        {filtered.length === 0 ? (
          <p className="px-3 py-4 text-center text-sm text-[var(--bm-text-muted)]">No matches</p>
        ) : (
          filtered.map((opt, index) => {
            const prevSection = index > 0 ? filtered[index - 1]?.section : undefined;
            const showSection = opt.section !== prevSection;
            return (
              <div key={opt.value}>
                {showSection ? (
                  <div
                    aria-hidden="true"
                    className={
                      "px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--bm-text-muted)] " +
                      (index > 0 ? "mt-3 border-t border-[var(--bm-border)] pt-3" : "pt-1")
                    }
                  >
                    {opt.section}
                  </div>
                ) : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={opt.selected}
                  data-state={opt.selected ? "checked" : "unchecked"}
                  onClick={() => handleSelect(opt.value)}
                  className={
                    "bm-option w-full min-h-[48px] justify-between text-left cursor-pointer " +
                    (opt.selected
                      ? "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                      : "hover:bg-[var(--bm-surface-subtle)]")
                  }
                >
                  <span className="flex min-w-0 items-center gap-2.5 truncate">
                    {opt.icon}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {opt.selected ? <Check size={16} aria-hidden="true" /> : null}
                </button>
              </div>
            );
          })
        )}
      </div>

      {availableFriends.length === 0 ? (
        <div className="flex items-center justify-between border-t border-[var(--bm-border)] px-2 pt-3 text-xs text-[var(--bm-text-muted)]">
          <span>No friends yet</span>
          <Link
            to="/app/friends/add"
            onClick={onClose}
            className="font-semibold text-[var(--bm-accent)] hover:underline"
          >
            Add friend
          </Link>
        </div>
      ) : null}
    </div>
  );
}
