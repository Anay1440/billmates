import { ArrowRight, Plus, UserPlus, Users } from "lucide-react";
import { Link } from "react-router";
import { ExpenseDetailModal } from "../components/ExpenseDetailModal";
import { PendingDraftsList } from "../components/PendingDraftsList";
import { HomeGroups } from "./HomeGroups";
import { RecentExpenses } from "./RecentExpenses";
import { useHomePageModel } from "./useHomePageModel";

export function HomePage() {
  const model = useHomePageModel();
  const {
    account,
    openAddExpense,
    isOnline,
    pendingDrafts,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    inspectedExpense,
    setInspectedExpense,
    defaultSummary,
    hasExtraCurrencies,
    overallNetFormatted,
    overallOweSum,
    overallOwedSum,
    overallHeadline,
    inspectedGroup,
  } = model;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Hi, {account.displayName}</h1>
          <p className="text-sm text-[var(--bm-text-muted)]">
            @{account.username} · Default currency {account.defaultCurrency}
          </p>
        </div>
      </div>

      {/* Overall balance */}
      <section
        aria-labelledby="overall-balance-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
      >
        <h2
          id="overall-balance-heading"
          className="text-xs font-semibold uppercase tracking-wider text-[var(--bm-text-muted)]"
        >
          Overall balance
        </h2>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p
              className={`text-3xl font-extrabold tracking-tight ${
                overallNetFormatted?.tone === "positive"
                  ? "text-[var(--bm-positive)]"
                  : overallNetFormatted?.tone === "negative"
                    ? "text-[var(--bm-negative)]"
                    : defaultSummary.net > 0
                      ? "text-[var(--bm-positive)]"
                      : defaultSummary.net < 0
                        ? "text-[var(--bm-negative)]"
                        : ""
              }`}
            >
              {overallHeadline}
            </p>
            {hasExtraCurrencies && (
              <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
                {overallNetFormatted?.approxNetMinor != null
                  ? "Estimated combined total (informational only)."
                  : "Combined estimate unavailable."}{" "}
                Actual debts and repayments always remain in their original currencies.
              </p>
            )}
            <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
              You owe <span className="font-medium text-[var(--bm-negative)]">{overallOweSum.text}</span>
              {" · "}
              You are owed{" "}
              <span className="font-medium text-[var(--bm-positive)]">{overallOwedSum.text}</span>
            </p>
          </div>
          <span className="rounded-full bg-[var(--bm-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--bm-accent)]">
            {account.defaultCurrency}
          </span>
        </div>
      </section>

      {/* Quick actions */}
      <section aria-label="Quick actions" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={(event) => openAddExpense(null, event.currentTarget)}
          className="flex items-center justify-between rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
              style={{
                backgroundColor: "var(--bm-accent-soft)",
                color: "var(--bm-accent)",
              }}
            >
              <Plus size={18} />
            </span>
            <div>
              <div className="text-sm font-semibold">Add expense</div>
              <div className="text-xs text-[var(--bm-text-muted)]">Group, friend or personal</div>
            </div>
          </div>
          <ArrowRight size={16} className="text-[var(--bm-text-muted)]" />
        </button>

        <Link
          to="/app/groups?create=1"
          className="flex items-center justify-between rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 hover:bg-[var(--bm-surface-subtle)]"
        >
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
              style={{
                backgroundColor: "var(--bm-accent-soft)",
                color: "var(--bm-accent)",
              }}
            >
              <Users size={18} />
            </span>
            <div>
              <div className="text-sm font-semibold">Create group</div>
              <div className="text-xs text-[var(--bm-text-muted)]">Add friends or guest members</div>
            </div>
          </div>
          <ArrowRight size={16} className="text-[var(--bm-text-muted)]" />
        </Link>

        <Link
          to="/app/friends"
          className="flex items-center justify-between rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 hover:bg-[var(--bm-surface-subtle)]"
        >
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
              style={{
                backgroundColor: "var(--bm-accent-soft)",
                color: "var(--bm-accent)",
              }}
            >
              <UserPlus size={18} />
            </span>
            <div>
              <div className="text-sm font-semibold">Friends & invites</div>
              <div className="text-xs text-[var(--bm-text-muted)]">Requests, QR & guest claims</div>
            </div>
          </div>
          <ArrowRight size={16} className="text-[var(--bm-text-muted)]" />
        </Link>
      </section>

      {/* Outstanding balances / groups */}
      <HomeGroups model={model} />

      {/* Recent expenses */}
      <PendingDraftsList
        drafts={pendingDrafts}
        isOnline={isOnline}
        syncing={syncing}
        onSyncNow={() => void syncNow(true)}
        onRetryDraft={(id) => void retryNeedsReviewDraft(id)}
        onEditDraft={(draft) =>
          openAddExpense({
            groupId: draft.payload.groupId ?? null,
            scopeType: draft.payload.scopeType,
            editingDraft: draft,
          })
        }
        onDiscardDraft={(id) => void discardDraft(id)}
      />

      <RecentExpenses model={model} />

      <ExpenseDetailModal
        expense={inspectedExpense}
        accountUid={account.uid}
        claimedGuestIds={account.claimedGuestIds}
        isActiveGroupMember={
          inspectedGroup
            ? (inspectedGroup.activeMemberUids ?? inspectedGroup.memberUids).includes(account.uid)
            : false
        }
        groupArchived={Boolean(inspectedGroup?.archived)}
        onClose={() => setInspectedExpense(null)}
        onEdit={(exp) =>
          openAddExpense({
            groupId: exp.groupId,
            editingExpense: exp,
            onCancel: () => setInspectedExpense(exp),
          })
        }
        onDeleted={() => undefined}
      />
    </div>
  );
}
