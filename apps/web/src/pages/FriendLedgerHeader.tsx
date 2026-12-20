import type { PublicProfile, RecurringExpenseRecord } from "@billmates/schemas";
import { Banknote, ChevronRight, Plus, Repeat, Settings2, UserMinus } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { IconButton } from "../common/ActionButton";
import { UserAvatar } from "../common/UserAvatar";
import { formatSignedMultiCurrency } from "../common/multiCurrency";
import { RecurringSchedulesCard } from "../components/RecurringSchedulesCard";
import type { FriendsPageModel } from "./useFriendsPageModel";

export function FriendLedgerHeader({
  model,
  pairId,
  friend,
  settingsOpen = false,
  settingsSection = "settings",
  recurringSchedules = [],
  schedulesLoading = false,
}: {
  model: FriendsPageModel;
  pairId: string;
  friend: PublicProfile;
  settingsOpen?: boolean;
  settingsSection?: "settings" | "recurring";
  recurringSchedules?: readonly RecurringExpenseRecord[];
  schedulesLoading?: boolean;
}) {
  const navigate = useNavigate();
  const {
    account,
    openAddExpense,
    pictures,
    setSettleTarget,
    setRemoveTarget,
    setRemoveError,
    getFriendBalances,
    balancesLoading,
    balancesError,
    rateInfo,
  } = model;

  const balances = getFriendBalances(friend.uid);
  const positivePrefix = `${friend.displayName} owes you`;
  const negativePrefix = `You owe ${friend.displayName}`;
  const overallFormatted = formatSignedMultiCurrency({
    entries: balances
      .filter((entry) => entry.totalMinor !== 0)
      .map((entry) => ({ currency: entry.currency, amountMinor: entry.totalMinor })),
    displayCurrency: account.defaultCurrency,
    snapshot: rateInfo,
    positivePrefix,
    negativePrefix,
  });
  const overallToneClass =
    overallFormatted?.tone === "positive"
      ? "text-[var(--bm-positive)]"
      : overallFormatted?.tone === "negative"
        ? "text-[var(--bm-negative)]"
        : "text-[var(--bm-text-muted)]";
  const overallParts = (() => {
    if (!overallFormatted || overallFormatted.text.includes(" · ")) return null;
    if (overallFormatted.text.startsWith(`${positivePrefix} `)) {
      return {
        prefix: `${positivePrefix} `,
        amount: overallFormatted.text.slice(positivePrefix.length + 1),
      };
    }
    if (overallFormatted.text.startsWith(`${negativePrefix} `)) {
      return {
        prefix: `${negativePrefix} `,
        amount: overallFormatted.text.slice(negativePrefix.length + 1),
      };
    }
    return null;
  })();
  const standaloneFormatted = formatSignedMultiCurrency({
    entries: balances
      .filter((entry) => entry.standaloneMinor !== 0)
      .map((entry) => ({ currency: entry.currency, amountMinor: entry.standaloneMinor })),
    displayCurrency: account.defaultCurrency,
    snapshot: rateInfo,
    positivePrefix: "Owes you",
    negativePrefix: "You owe",
  });
  const groupFormatted = formatSignedMultiCurrency({
    entries: balances
      .filter((entry) => entry.groupMinor !== 0)
      .map((entry) => ({ currency: entry.currency, amountMinor: entry.groupMinor })),
    displayCurrency: account.defaultCurrency,
    snapshot: rateInfo,
    positivePrefix: "Owes you",
    negativePrefix: "You owe",
  });
  const hasGroupBalance = balances.some((entry) => entry.groupMinor !== 0);
  const hasObligation =
    !balancesLoading && !balancesError && Boolean(overallFormatted || standaloneFormatted);

  return (
    <div className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6 space-y-5">
      <div className="flex flex-nowrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {!settingsOpen && (
            <UserAvatar
              displayName={friend.displayName}
              avatarUrl={pictures.get(friend.uid)}
              size="lg"
            />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {friend.displayName}
            </h1>
            <p className="truncate text-xs text-[var(--bm-text-muted)]">@{friend.username}</p>
          </div>
        </div>

        {!settingsOpen && (
          <div className="flex shrink-0 items-center gap-2">
            <IconButton
              label="Add expense"
              showLabelOnDesktop
              icon={Plus}
              size={16}
              variant="primary"
              onClick={(event) =>
                openAddExpense({
                  scopeType: "standalone",
                  counterpartyId: friend.uid,
                  trigger: event.currentTarget,
                })
              }
            />
            <IconButton
              label="Settings"
              showLabelOnDesktop
              icon={Settings2}
              size={16}
              onClick={() => navigate(`/app/friends/${friend.uid}/settings`)}
            />
          </div>
        )}
      </div>

      {settingsOpen ? (
        settingsSection === "recurring" ? (
          <RecurringSchedulesCard
            schedules={recurringSchedules}
            loading={schedulesLoading}
            canManage={true}
            emptyMessage={`No recurring expenses with ${friend.displayName} yet. Add an expense and turn on Repeat expense to create one.`}
            onEdit={(sched, onCancel) =>
              openAddExpense({
                scopeType: "standalone",
                counterpartyId: friend.uid,
                editingSchedule: sched,
                onCancel,
              })
            }
          />
        ) : (
        <div className="space-y-4 border-t border-[var(--bm-border)] pt-5">
          <div>
            <h2 className="text-lg font-bold">Friend settings</h2>
            <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
              Manage your connection with {friend.displayName}. Shared expenses, groups, and balances
              stay intact if you remove them.
            </p>
          </div>
          <div className="bm-directory overflow-hidden">
            <Link to={`/app/friends/${friend.uid}/settings/recurring`}>
              <span className="bm-icon shrink-0">
                <Repeat size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-sm">
                  Recurring expenses ({recurringSchedules.length})
                </strong>
                <span className="block truncate text-xs text-[var(--bm-text-muted)]">
                  View, edit, pause, or delete recurring expenses with {friend.displayName}
                </span>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                setRemoveError(null);
                setRemoveTarget({
                  kind: "friend",
                  pairId,
                  displayName: friend.displayName,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-negative)] px-3 py-1.5 text-xs font-semibold text-[var(--bm-negative)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              <UserMinus size={14} />
              <span>Remove {friend.displayName}</span>
            </button>
          </div>
        </div>
        )
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bm-surface-subtle)] px-4 py-3 text-sm">
          <div className="min-w-0 flex-1 space-y-1">
            {balancesError ? (
              <span className="text-xs text-[var(--bm-text-muted)]">Balance unavailable</span>
            ) : balancesLoading ? (
              <span className="text-xs text-[var(--bm-text-muted)]">Loading balance…</span>
            ) : overallFormatted ? (
              <div className="font-semibold">
                {overallParts ? (
                  <>
                    <span>{overallParts.prefix}</span>
                    <span className={overallToneClass}>{overallParts.amount}</span>
                  </>
                ) : (
                  <span className={overallToneClass}>{overallFormatted.text}</span>
                )}
              </div>
            ) : (
              <div className="font-semibold text-[var(--bm-text-muted)]">Settled</div>
            )}

            {!balancesLoading && !balancesError && hasGroupBalance ? (
              <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-[var(--bm-text-muted)]">
                <span>
                  Non-groups: {standaloneFormatted ? standaloneFormatted.text : "Settled"}
                </span>
                <span>Groups: {groupFormatted ? groupFormatted.text : "Settled"}</span>
              </div>
            ) : null}
          </div>

          {hasObligation ? (
            <IconButton
              label="Record repayment"
              showLabelOnDesktop
              icon={Banknote}
              size={16}
              onClick={() =>
                setSettleTarget({
                  title: `Standalone repayment with ${friend.displayName}`,
                  people: [
                    {
                      personId: account.uid,
                      uid: account.uid,
                      displayName: account.displayName,
                    },
                    {
                      personId: friend.uid,
                      uid: friend.uid,
                      displayName: friend.displayName,
                    },
                  ],
                })
              }
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
