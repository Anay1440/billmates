import { formatMinorUnits } from "@billmates/core";
import { ChevronRight, PencilLine } from "lucide-react";
import { AmountText } from "../common/BalanceText";
import type { SuggestedSettlement } from "../common/settlementSuggestions";

export function SettleSuggestions({
  suggestions,
  getName,
  isMePerson,
  onSelect,
  onCustom,
}: {
  suggestions: readonly SuggestedSettlement[];
  getName: (personId: string) => string;
  isMePerson: (personId: string) => boolean;
  onSelect: (suggestion: SuggestedSettlement) => void;
  onCustom: () => void;
}) {
  return (
    <div className="mt-4 space-y-3">
      <p className="text-xs text-[var(--bm-text-muted)]">
        Choose a suggested settlement or enter a custom one.
      </p>

      <div className="space-y-2" role="list" aria-label="Suggested settlements">
        {suggestions.map((suggestion) => {
          const fromIsMe = isMePerson(suggestion.fromPersonId);
          const toIsMe = isMePerson(suggestion.toPersonId);
          const fromLabel = fromIsMe ? "You" : getName(suggestion.fromPersonId);
          const toLabel = toIsMe ? "you" : getName(suggestion.toPersonId);
          const description = `${fromLabel} ${fromIsMe ? "owe" : "owes"} ${toLabel}`;
          const formattedAmount = formatMinorUnits(
            suggestion.amountMinor,
            suggestion.currency,
          );

          return (
            <button
              key={suggestion.id}
              type="button"
              role="listitem"
              onClick={() => onSelect(suggestion)}
              className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-3 text-left transition-colors hover:bg-[var(--bm-surface-subtle)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-[var(--bm-text)]">
                  {description}
                </span>
                <span className="block text-xs text-[var(--bm-text-muted)]">
                  {suggestion.currency}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-sm font-semibold">
                  <AmountText text={formattedAmount} owes={fromIsMe} />
                </span>
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="text-[var(--bm-text-muted)]"
                />
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onCustom}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-4 py-3 text-left transition-colors hover:border-[var(--bm-accent)] hover:bg-[var(--bm-surface)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bm-surface)] text-[var(--bm-text-muted)] border border-[var(--bm-border)]">
            <PencilLine size={15} aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--bm-text)]">
              Custom settlement
            </span>
            <span className="block text-xs text-[var(--bm-text-muted)]">
              Choose people, amount and currency
            </span>
          </span>
        </span>
        <ChevronRight
          size={16}
          aria-hidden="true"
          className="shrink-0 text-[var(--bm-text-muted)]"
        />
      </button>
    </div>
  );
}
