import { Users } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import { Combobox, type ComboboxOption } from "../common/Combobox";
import { compactNames } from "../common/ledgerNames";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function formatSelectedFriendSummary(
  selectedNames: readonly string[],
  allNames: string[],
): string {
  if (selectedNames.length === 0) return "";
  const short = compactNames(allNames);
  const firstNames = selectedNames.map((name) => short(name));
  if (firstNames.length <= 3) return firstNames.join(", ");
  return `${firstNames.slice(0, 2).join(", ")}, +${firstNames.length - 2}`;
}

export function ExpenseFriendsPicker({ model }: { model: AddExpenseSheetModel }) {
  const {
    onClose,
    standalonePool,
    personPicture,
    isMe,
    selectedFriendIds,
    hasMultipleStandaloneFriends,
    toggleStandaloneFriend,
  } = model;

  const availableFriends = useMemo(
    () => standalonePool.filter((person) => !isMe(person.personId)),
    [standalonePool, isMe],
  );

  const options = useMemo<ComboboxOption[]>(
    () =>
      availableFriends.map((person) => ({
        value: person.personId,
        label: person.displayName,
        icon: personPicture(person),
      })),
    [availableFriends, personPicture],
  );

  const displayValue = useMemo(() => {
    const selectedNames = availableFriends
      .filter((person) => selectedFriendIds.includes(person.personId))
      .map((person) => person.displayName);
    return formatSelectedFriendSummary(
      selectedNames,
      availableFriends.map((person) => person.displayName),
    );
  }, [availableFriends, selectedFriendIds]);

  if (availableFriends.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 text-center">
        <p className="text-xs text-[var(--bm-text-muted)]">
          No friends yet. Add a friend or switch to Group / Personal.
        </p>
        <Link
          to="/app/friends/add"
          onClick={onClose}
          className="mt-2 inline-flex items-center rounded-xl px-3 py-1.5 text-xs font-semibold"
          style={{
            backgroundColor: "var(--bm-accent)",
            color: "var(--bm-on-accent)",
          }}
        >
          Add friend
        </Link>
      </div>
    );
  }

  return (
    <div>
      <label
        htmlFor="sheet-friends"
        className="block text-sm font-medium text-[var(--bm-text-muted)]"
      >
        Friends
      </label>
      <Combobox
        id="sheet-friends"
        mode="multi"
        options={options}
        values={selectedFriendIds}
        displayValue={displayValue}
        leadingIcon={<Users size={15} />}
        placeholder="Choose friends"
        emptyMessage="No matching friends."
        onToggle={toggleStandaloneFriend}
        className="mt-1.5"
      />
      {selectedFriendIds.length === 0 ? (
        <p className="mt-1.5 text-xs text-[var(--bm-text-muted)]">
          Select one or more friends to split this expense with.
        </p>
      ) : hasMultipleStandaloneFriends ? (
        <p className="mt-1.5 text-xs text-[var(--bm-text-muted)]">
          Added to each friend&apos;s individual ledger. You must be the payer when splitting with multiple friends.
        </p>
      ) : null}
    </div>
  );
}
