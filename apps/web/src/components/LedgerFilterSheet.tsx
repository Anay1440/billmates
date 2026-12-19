import { useEffect, useState } from "react";
import { useBackDismiss } from "../common/useBackDismiss";
import { useEscapeKey } from "../common/useEscapeKey";
import { SlidersHorizontal, X } from "lucide-react";
import { Checkbox, DateRangePicker, Select, SelectItem } from "../common/Controls";
import {
  DEFAULT_LEDGER_FILTERS,
  hasActiveLedgerFilters,
  type LedgerFilters,
} from "../common/ledgerEntries";

const ALL_CATEGORIES_VALUE = "__all__";

export function LedgerFilterSheet({
  open,
  categories,
  filters,
  deletedCount,
  onApply,
  onClose,
}: {
  open: boolean;
  categories: readonly string[];
  filters: LedgerFilters;
  deletedCount: number;
  onApply: (next: LedgerFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<LedgerFilters>(filters);

  useEffect(() => {
    if (open) setDraft(filters);
  }, [open, filters]);

  useBackDismiss(open, onClose);
  useEscapeKey(open, onClose, (event) => {
    // Let open Select or DateRangePicker popovers handle Escape first.
    const target = event.target as HTMLElement | null;
    return Boolean(
      target?.closest('[role="listbox"]') ||
        target?.closest('[role="dialog"][aria-label="Choose date range"]'),
    );
  });

  if (!open) return null;

  const canReset = hasActiveLedgerFilters(draft);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ledger-filter-title"
        className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-6 shadow-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bm-surface-subtle)] text-[var(--bm-accent)]">
              <SlidersHorizontal size={18} aria-hidden="true" />
            </span>
            <h2 id="ledger-filter-title" className="text-base font-bold">
              Filter ledger
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close filters"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="ledger-filter-category"
              className="shrink-0 text-sm font-medium text-[var(--bm-text-muted)]"
            >
              Category
            </label>
            <Select
              id="ledger-filter-category"
              value={draft.category || ALL_CATEGORIES_VALUE}
              onValueChange={(next) =>
                setDraft((prev) => ({
                  ...prev,
                  category: next === ALL_CATEGORIES_VALUE ? "" : next,
                }))
              }
              className="w-56 max-w-[65%] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)]"
            >
              <SelectItem value={ALL_CATEGORIES_VALUE}>
                All categories
              </SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </Select>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="ledger-filter-date-range"
              className="shrink-0 text-sm font-medium text-[var(--bm-text-muted)]"
            >
              Date range
            </label>
            <DateRangePicker
              id="ledger-filter-date-range"
              aria-label="Filter date range"
              from={draft.dateFrom}
              to={draft.dateTo}
              className="w-56 max-w-[65%] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)]"
              onRangeChange={(next) =>
                setDraft((prev) => ({
                  ...prev,
                  dateFrom: next.from,
                  dateTo: next.to,
                }))
              }
            />
          </div>

          <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3.5">
            <label
              htmlFor="ledger-show-deleted"
              className="flex cursor-pointer items-start gap-3"
            >
              <span className="mt-0.5 shrink-0">
                <Checkbox
                  id="ledger-show-deleted"
                  checked={draft.showDeleted}
                  onCheckedChange={(checked) =>
                    setDraft((prev) => ({ ...prev, showDeleted: checked }))
                  }
                />
              </span>
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold text-[var(--bm-text)]">
                  Show deleted & undone records
                  {deletedCount > 0 ? (
                    <span className="ml-1.5 text-xs font-normal text-[var(--bm-text-muted)]">
                      ({deletedCount} loaded)
                    </span>
                  ) : null}
                </span>
                <span className="block text-xs text-[var(--bm-text-muted)]">
                  Hidden by default. Includes deleted expenses and undone
                  repayments.
                </span>
              </span>
            </label>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!canReset}
            onClick={() => setDraft(DEFAULT_LEDGER_FILTERS)}
            className="rounded-xl border border-[var(--bm-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(draft);
              onClose();
            }}
            className="rounded-xl bg-[var(--bm-accent)] px-4 py-2 text-sm font-semibold text-[var(--bm-on-accent)] hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            Apply filters
          </button>
        </div>
      </div>
    </div>
  );
}
