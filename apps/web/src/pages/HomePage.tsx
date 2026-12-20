import { formatMinorUnits } from "@billmates/core";
import { balanceColor } from "../common/BalanceText";
import { ArrowRight, Plus, UserPlus, Users } from "lucide-react";
import { Link } from "react-router";
import { ExpenseDetailModal } from "../components/ExpenseDetailModal";
import { PendingDraftsList } from "../components/PendingDraftsList";
import { HomeGroups } from "./HomeGroups";
import { UpdateBanner } from "../pwa/UpdateControls";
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
    overallNetFormatted,
    overallOweSum,
    overallOwedSum,
    inspectedGroup,
  } = model;
  const estimate = overallNetFormatted?.approxNetMinor;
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

      <UpdateBanner />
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
        <div className="mt-2">
          <p className="text-3xl font-extrabold tracking-tight">
            {estimate != null ? (
              <>
                ≈{" "}
                <span className={estimate === 0 ? undefined : balanceColor(estimate < 0)}>
                  {estimate < 0 ? "-" : ""}{formatMinorUnits(Math.abs(estimate), account.defaultCurrency)}
                </span>
              </>
            ) : overallNetFormatted ? (
              overallNetFormatted.parts.map(({ amount, tone }, index) => (
                <span key={tone}>
                  {index > 0 ? " · " : ""}
                  <span className={balanceColor(tone === "negative")}>
                    {tone === "negative" ? "-" : ""}{amount}
                  </span>
                </span>
              ))
            ) : (
              formatMinorUnits(0, account.defaultCurrency)
            )}
          </p>
          <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
            You owe <span className="font-medium text-[var(--bm-negative)]">{overallOweSum.text}</span>
            {" · "}
            You are owed{" "}
            <span className="font-medium text-[var(--bm-positive)]">{overallOwedSum.text}</span>
          </p>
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
