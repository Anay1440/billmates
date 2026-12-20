import {
  SUPPORTED_CURRENCIES,
  getCurrencyDefinition,
  parseDecimalToMinorUnits,
  type CurrencyCode,
} from "@billmates/core";
import type { RecordSettlementResult } from "@billmates/schemas";
import { ArrowLeft, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Spinner } from "../common/ActionButton";
import { formatMinorInput } from "../common/AddExpenseSheetShared";
import { compactNames } from "../common/ledgerNames";
import type { SuggestedSettlement } from "../common/settlementSuggestions";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { Select, SelectItem } from "../common/Controls";
import { SettleSuggestions } from "./SettleSuggestions";

export interface SettlePersonOption {
  readonly personId: string;
  readonly uid: string | null;
  readonly displayName: string;
}

import { createRetryKey as makeRetryKey } from "../common/retryKey";
import { useBackDismiss } from "../common/useBackDismiss";
import { useEscapeKey } from "../common/useEscapeKey";

const createRetryKey = () => makeRetryKey("settle");

export function SettleModal({
  open,
  scopeType,
  groupId,
  scopeTitle,
  accountUid,
  claimedGuestIds,
  people,
  defaultCurrency,
  initialFromPersonId,
  initialToPersonId,
  initialAmount,
  suggestions = [],
  onClose,
  onSettled,
}: {
  open: boolean;
  scopeType: "group" | "standalone";
  groupId?: string | null;
  scopeTitle: string;
  accountUid: string;
  claimedGuestIds: readonly string[];
  people: readonly SettlePersonOption[];
  defaultCurrency: CurrencyCode;
  initialFromPersonId?: string;
  initialToPersonId?: string;
  initialAmount?: string;
  suggestions?: readonly SuggestedSettlement[];
  onClose: () => void;
  onSettled?: (result: RecordSettlementResult) => void;
}) {
  const { recordSettlement } = useAuth();
  const isMePersonId = (personId: string) =>
    personId === accountUid || claimedGuestIds.includes(personId);
  const myPerson =
    people.find(
      (p) => p.personId === accountUid || p.uid === accountUid || claimedGuestIds.includes(p.personId),
    ) ?? people[0];

  const hasInitialPrefill = Boolean(
    initialFromPersonId || initialToPersonId || initialAmount,
  );
  const hasSuggestions = suggestions.length > 0;
  const defaultFrom = initialFromPersonId ?? myPerson?.personId ?? accountUid;
  const defaultTo = initialToPersonId ?? people.find((p) => p.personId !== defaultFrom)?.personId ?? "";
  const [step, setStep] = useState<"choose" | "form">(
    hasSuggestions && !hasInitialPrefill ? "choose" : "form",
  );
  const [fromPersonId, setFromPersonId] = useState(defaultFrom);
  const [toPersonId, setToPersonId] = useState(defaultTo);
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [amount, setAmount] = useState(initialAmount ?? "");
  const [note, setNote] = useState("");
  const [retryKey, setRetryKey] = useState(createRetryKey);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const lastScopeRef = useRef<string | null | undefined>(groupId);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    const scopeChanged = lastScopeRef.current !== groupId;
    if (wasOpenRef.current && !scopeChanged) return;
    wasOpenRef.current = true;
    lastScopeRef.current = groupId;
    setStep(suggestions.length > 0 && !hasInitialPrefill ? "choose" : "form");
    setFromPersonId(defaultFrom);
    setToPersonId(defaultTo);
    setCurrency(defaultCurrency);
    setAmount(initialAmount ?? "");
    setNote("");
    setRetryKey(createRetryKey());
    setError(null);
  }, [
    open,
    groupId,
    defaultFrom,
    defaultTo,
    initialAmount,
    defaultCurrency,
    hasInitialPrefill,
    suggestions.length,
  ]);

  useBackDismiss(open, onClose);
  useEscapeKey(open, onClose);

  const formatName = useMemo(
    () => compactNames(people.map((p) => p.displayName)),
    [people],
  );
  const personLabel = (p: SettlePersonOption) => {
    const label = formatName(p.displayName);
    return p.personId === myPerson?.personId ? `${label} (You)` : label;
  };
  const getName = (personId: string) => {
    const person = people.find((p) => p.personId === personId);
    return formatName(person?.displayName ?? personId);
  };

  function handleSelectSuggestion(suggestion: SuggestedSettlement) {
    setFromPersonId(suggestion.fromPersonId);
    setToPersonId(suggestion.toPersonId);
    setCurrency(suggestion.currency);
    setAmount(formatMinorInput(suggestion.amountMinor, suggestion.currency));
    setNote("");
    setError(null);
    setStep("form");
  }

  function handleSelectCustom() {
    setFromPersonId(defaultFrom);
    setToPersonId(defaultTo);
    setCurrency(defaultCurrency);
    setAmount("");
    setNote("");
    setError(null);
    setStep("form");
  }

  if (!open) return null;

  const currencyDef = getCurrencyDefinition(currency);
  const showBack = step === "form" && hasSuggestions;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const amountMinor = parseDecimalToMinorUnits(amount, currency);
    if (amountMinor === null) {
      setError(`Enter a valid positive amount in ${currency}.`);
      return;
    }
    if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) {
      setError("Select two different people for the settlement.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await recordSettlement({
        scopeType,
        groupId: scopeType === "group" ? (groupId ?? undefined) : undefined,
        fromPersonId,
        toPersonId,
        amountMinor,
        currency,
        note: note.trim() || undefined,
        retryKey,
      });
      onSettled?.(result);
      onClose();
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  }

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
        aria-labelledby="settle-modal-title"
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain touch-pan-y rounded-t-2xl sm:rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {showBack ? (
              <button
                type="button"
                aria-label="Back to suggested settlements"
                onClick={() => {
                  setError(null);
                  setStep("choose");
                }}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
              >
                <ArrowLeft size={18} />
              </button>
            ) : null}
            <div className="min-w-0">
              <h2 id="settle-modal-title" className="text-lg font-bold">
                Record settlement
              </h2>
              <p className="truncate text-xs text-[var(--bm-text-muted)]">{scopeTitle}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close record settlement"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {step === "choose" && hasSuggestions ? (
          <SettleSuggestions
            suggestions={suggestions}
            getName={getName}
            isMePerson={isMePersonId}
            onSelect={handleSelectSuggestion}
            onCustom={handleSelectCustom}
          />
        ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
            >
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="settle-from" className="block text-xs font-medium text-[var(--bm-text-muted)]">
                Paid by
              </label>
              <Select
                id="settle-from"
                value={fromPersonId}
                onValueChange={(next) => setFromPersonId(next)}
                className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-sm"
              >
                {people.map((p) => (
                  <SelectItem key={p.personId} value={p.personId}>
                    {personLabel(p)}
                  </SelectItem>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="settle-to" className="block text-xs font-medium text-[var(--bm-text-muted)]">
                Paid to
              </label>
              <Select
                id="settle-to"
                value={toPersonId}
                onValueChange={(next) => setToPersonId(next)}
                className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-sm"
              >
                {people.map((p) => (
                  <SelectItem key={p.personId} value={p.personId}>
                    {personLabel(p)}
                  </SelectItem>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-[1fr_110px] gap-2">
            <div>
              <label
                htmlFor="settle-amount"
                className="block text-xs font-medium text-[var(--bm-text-muted)]"
              >
                Amount
              </label>
              <div className="bm-input-shell mt-1 flex items-center gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2">
                <span className="text-base font-semibold text-[var(--bm-text-muted)]">
                  {currencyDef?.symbol ?? currency}
                </span>
                <input
                  autoComplete="off"
                  id="settle-amount"
                  type="search"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="100"
                  className="w-full bg-transparent text-lg font-bold focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="settle-currency"
                className="block text-xs font-medium text-[var(--bm-text-muted)]"
              >
                Currency
              </label>
              <Select
                id="settle-currency"
                value={currency}
                onValueChange={(next) => setCurrency(next as CurrencyCode)}
                className="mt-1 h-[44px] w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 text-sm"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code}
                  </SelectItem>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <label htmlFor="settle-note" className="block text-xs font-medium text-[var(--bm-text-muted)]">
              Note (optional)
            </label>
            <input
              autoComplete="off"
              id="settle-note"
              type="search"
              maxLength={160}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="UPI transfer"
              className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--bm-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              aria-busy={submitting || undefined}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              {submitting ? <Spinner size={14} /> : null}
              <span>{submitting ? "Saving…" : "Record settlement"}</span>
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
