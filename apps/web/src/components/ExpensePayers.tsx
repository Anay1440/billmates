import { formatMinorUnits } from "@billmates/core";
import { ChevronDown, Users } from "lucide-react";
import { MULTI_PAYER_VALUE, getSplitMethodLabel } from "../common/AddExpenseSheetShared";
import { Select, SelectItem } from "../common/Controls";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpensePayers({ model }: { model: AddExpenseSheetModel }) {
  const {
    accountUid,
    scopeType,
    showPanel,
    amount,
    setAmount,
    currency,
    membersLoading,
    splitMethod,
    multiPayer,
    setMultiPayer,
    payerId,
    setPayerId,
    contributionsInput,
    setContributionsInput,
    participantIds,
    peoplePool,
    personPicture,
    previewResult,
    hasMultipleStandaloneFriends,
    isMe,
  } = model;
  const payerPool =
    scopeType === "standalone"
      ? hasMultipleStandaloneFriends
        ? peoplePool.filter((person) => isMe(person.personId))
        : peoplePool.filter(
            (person) =>
              isMe(person.personId) || participantIds.includes(person.personId),
          )
      : peoplePool;
  const allowMultiPayer = !hasMultipleStandaloneFriends && payerPool.length > 1;
  return (
    <>
      {splitMethod !== "itemized" && (
        <label className="flex items-center justify-between gap-2 text-sm font-semibold">
          Total ({currency})
          <input
            autoComplete="off"
            aria-label="Split total"
            type="search"
            inputMode="decimal"
            value={amount}
            placeholder="0"
            onChange={(e) => setAmount(e.target.value)}
            className="w-32 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-right text-sm"
          />
        </label>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="sheet-payer" className="shrink-0 text-sm font-medium text-[var(--bm-text-muted)]">
            Paid by
          </label>

          <Select
            id="sheet-payer"
            value={
              hasMultipleStandaloneFriends
                ? accountUid
                : multiPayer
                  ? MULTI_PAYER_VALUE
                  : payerId
            }
            onValueChange={(next) => {
              if (hasMultipleStandaloneFriends) return;
              if (next === MULTI_PAYER_VALUE) {
                setMultiPayer(true);
              } else {
                setMultiPayer(false);
                setPayerId(next);
              }
            }}
            disabled={membersLoading || payerPool.length === 0 || hasMultipleStandaloneFriends}
            className="w-52 max-w-[65%] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)]"
          >
            {payerPool.map((person) => (
              <SelectItem key={person.personId} value={person.personId} textValue={person.displayName}>
                <span className="inline-flex items-center gap-2">
                  {personPicture(person)}
                  {isMe(person.personId) ? `${person.displayName} (You)` : person.displayName}
                </span>
              </SelectItem>
            ))}
            {allowMultiPayer ? (
              <SelectItem value={MULTI_PAYER_VALUE} textValue="Multiple payers">
                <span className="inline-flex items-center gap-2">
                  <Users size={15} className="text-[var(--bm-accent)]" />
                  Multiple payers
                </span>
              </SelectItem>
            ) : null}
          </Select>
        </div>

        {hasMultipleStandaloneFriends ? (
          <p className="text-xs text-[var(--bm-text-muted)]">
            Only you can be the payer when splitting a non-group expense with multiple friends.
          </p>
        ) : null}

        {multiPayer && allowMultiPayer ? (
          <div className="space-y-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3">
            {payerPool.map((person) => (
              <div key={person.personId} className="flex items-center justify-between gap-3 text-xs">
                <span className="flex min-w-0 items-center gap-2 font-medium wrap-anywhere">
                  {personPicture(person)}
                  {isMe(person.personId) ? `${person.displayName} (You)` : person.displayName}
                </span>
                <input
                  autoComplete="off"
                  type="search"
                  inputMode="decimal"
                  aria-label={`Paid by ${person.displayName}`}
                  value={contributionsInput[person.personId] ?? ""}
                  onChange={(e) =>
                    setContributionsInput((prev) => ({
                      ...prev,
                      [person.personId]: e.target.value,
                    }))
                  }
                  placeholder="0"
                  className="w-28 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-2.5 py-1.5 text-right text-xs font-semibold"
                />
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3">
        <label
          htmlFor="sheet-split-method"
          className="shrink-0 text-sm font-medium text-[var(--bm-text-muted)]"
        >
          Split method
        </label>
        <button
          id="sheet-split-method"
          type="button"
          data-panel="SplitMethod"
          onClick={() => showPanel("SplitMethod")}
          disabled={membersLoading || peoplePool.length === 0}
          className="bm-select w-52 max-w-[65%] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)] cursor-pointer"
        >
          <span>{getSplitMethodLabel(splitMethod)}</span>
          <ChevronDown size={15} />
        </button>
      </div>

      {/* Live share preview */}
      {previewResult.ok ? (
        <output
          aria-live="polite"
          className="block rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5"
        >
          <div className="space-y-1">
            {previewResult.shares.map((share) => {
              const person = peoplePool.find((m) => m.personId === share.personId);
              return (
                <div key={share.personId} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--bm-text-muted)]">
                    {isMe(share.personId) ? "Your share" : `${person?.displayName ?? share.personId}'s share`}
                  </span>
                  <span className="font-bold text-[var(--bm-accent)]">
                    {formatMinorUnits(share.shareMinor, currency)}
                  </span>
                </div>
              );
            })}
          </div>
        </output>
      ) : null}
    </>
  );
}
