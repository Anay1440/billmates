import { formatMinorUnits } from "@billmates/core";
import { ChevronRight, Edit3, History, List, MessageSquare, Paperclip, Trash2 } from "lucide-react";
import { displayExpenseTime } from "../common/expenseTime";
import type { ExpenseDetailModalModel } from "./useExpenseDetailModalModel";
import { UserAvatar } from "../common/UserAvatar";

export function ExpenseOverview({ model }: { model: ExpenseDetailModalModel }) {
  const {
    expense,
    accountUid,
    claimedGuestIds,
    onClose,
    onEdit,
    profileId,
    pictures,
    revisionsLoading,
    comments,
    attachments,
    setConfirmOpen,
    setPanel,
    canModify,
    latestRevision,
    latestComment,
    itemizedDetails,
    personLabel,
    personLabelCapital,
  } = model;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-[var(--bm-accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--bm-accent)]">
          {expense.category}
        </span>
        {expense.tags.map((tag) => (
          <span
            key={tag}
            className="rounded-full border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 py-0.5 text-[var(--bm-text-muted)]"
          >
            #{tag}
          </span>
        ))}
        <time dateTime={expense.expenseDate}>{displayExpenseTime(expense.expenseDate, true)}</time>
        <span className="text-[var(--bm-text-muted)]">
          Added by {personLabel(expense.createdBy, expense.createdByName)} via {expense.sourceLabel}
        </span>
      </div>

      <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--bm-text-muted)]">
          {expense.splitMethod === "imported_net" ? "Imported net impact" : "Payments & shares"}
        </h3>
        {expense.importSource?.format === "splitwise_csv" && expense.splitMethod === "exact" && (
          <p className="text-xs text-[var(--bm-text-muted)]">
            Original payer and shares inferred from Splitwise net amounts.
          </p>
        )}
        {expense.splitMethod === "imported_net" && expense.importedNet ? (
          <>
            <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
              Payer and share details are unknown; signed net balances sum to zero.
            </p>
            <ul className="mt-2 divide-y divide-[var(--bm-border)] text-sm">
              {expense.importedNet.netAllocations.map((alloc) => {
                const display =
                  expense.participants.find((p) => p.personId === alloc.personId)?.displayName ??
                  alloc.personId;
                const isSelf = alloc.personId === accountUid || claimedGuestIds.includes(alloc.personId);
                return (
                  <li key={alloc.personId} className="flex items-center justify-between py-2">
                    <span className="font-medium">{isSelf ? `${display} (You)` : display}</span>
                    <span
                      className={`text-xs font-semibold ${
                        alloc.netMinor > 0
                          ? "text-[var(--bm-positive)]"
                          : alloc.netMinor < 0
                            ? "text-[var(--bm-negative)]"
                            : "text-[var(--bm-text-muted)]"
                      }`}
                    >
                      {alloc.netMinor > 0
                        ? `+${formatMinorUnits(alloc.netMinor, expense.currency)}`
                        : alloc.netMinor < 0
                          ? `-${formatMinorUnits(-alloc.netMinor, expense.currency)}`
                          : formatMinorUnits(0, expense.currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--bm-border)] text-sm">
            {expense.participants.map((p) => (
              <li key={p.personId} className="flex items-center justify-between py-2">
                <span className="flex min-w-0 items-center gap-2 pr-2 font-medium wrap-anywhere">
                  <UserAvatar
                    size="sm"
                    displayName={p.displayName}
                    avatarUrl={pictures.get(profileId(p.personId))}
                  />
                  {p.personId === accountUid || claimedGuestIds.includes(p.personId)
                    ? `${p.displayName} (You)`
                    : p.displayName}
                </span>
                <div className="text-right text-xs text-[var(--bm-text-muted)]">
                  {p.paidMinor > 0 && (
                    <>
                      <span>Paid {formatMinorUnits(p.paidMinor, expense.currency)}</span>
                      <span className="mx-1.5">·</span>
                    </>
                  )}
                  <span>Share {formatMinorUnits(p.shareMinor, expense.currency)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="bm-directory">
        {(
          [
            ...(itemizedDetails
              ? [
                  {
                    key: "Items" as const,
                    icon: List,
                    label: `Items (${itemizedDetails.items.length})`,
                    note: [
                      `Subtotal ${formatMinorUnits(itemizedDetails.itemsSubtotalMinor, expense.currency)}`,
                      itemizedDetails.discountMinor > 0
                        ? `-${formatMinorUnits(itemizedDetails.discountMinor, expense.currency)} disc`
                        : null,
                      itemizedDetails.taxMinor > 0
                        ? `+${formatMinorUnits(itemizedDetails.taxMinor, expense.currency)} tax`
                        : null,
                      itemizedDetails.tipMinor > 0
                        ? `+${formatMinorUnits(itemizedDetails.tipMinor, expense.currency)} tip`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  },
                ]
              : []),
            {
              key: "History" as const,
              icon: History,
              label: "Revision history",
              note: revisionsLoading
                ? "Loading history…"
                : latestRevision
                  ? `v${latestRevision.version} · ${latestRevision.summary}`
                  : "No revisions visible",
            },
            {
              key: "Discussion" as const,
              icon: MessageSquare,
              label: `Discussion (${comments.length})`,
              note: latestComment
                ? `${personLabelCapital(latestComment.authorId, latestComment.authorName)}: ${latestComment.body}`
                : "No comments yet",
            },
            {
              key: "Receipts" as const,
              icon: Paperclip,
              label: `Receipts (${attachments.length})`,
              note:
                attachments.length === 0
                  ? "No receipts attached"
                  : attachments.length === 1
                    ? (attachments[0]?.fileName ?? "1 receipt attached")
                    : `${attachments.length} receipts attached`,
            },
          ] satisfies {
            key: "Items" | "History" | "Discussion" | "Receipts";
            icon: typeof History;
            label: string;
            note: string;
          }[]
        ).map(({ key, icon: Icon, label, note }) => (
          <button
            type="button"
            key={key}
            onClick={() => setPanel(key)}
            className="flex w-full items-center gap-3 border-b last:border-b-0 border-[var(--bm-border)] p-3 text-left hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
          >
            <Icon size={18} className="text-[var(--bm-accent)]" />
            <span className="min-w-0 flex-1">
              <strong className="block text-sm">{label}</strong>
              <span className="block truncate text-xs text-[var(--bm-text-muted)]">{note}</span>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>

      {canModify ? (
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--bm-border)] pt-3">
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--bm-negative)] px-3.5 text-sm font-semibold text-[var(--bm-negative)] transition-colors hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
          >
            <Trash2 size={15} aria-hidden="true" />
            <span>Delete</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(expense);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--bm-accent)] px-3.5 text-sm font-semibold text-[var(--bm-on-accent)] transition-colors hover:bg-[var(--bm-accent-hover)] cursor-pointer"
          >
            <Edit3 size={15} aria-hidden="true" />
            <span>Edit expense</span>
          </button>
        </div>
      ) : null}
    </>
  );
}
