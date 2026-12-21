import { formatMinorUnits, getCurrencyDefinition, parseDecimalToMinorUnits } from "@billmates/core";
import type { SettlementRecord } from "@billmates/schemas";
import { Banknote, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { IconButton, Spinner } from "../common/ActionButton";
import { createRetryKey as makeRetryKey } from "../common/retryKey";
import { useBackDismiss } from "../common/useBackDismiss";
import { useEscapeKey } from "../common/useEscapeKey";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { displayExpenseTime } from "../common/expenseTime";

const createRetryKey = () => makeRetryKey("settle_edit");

function minorToDecimalInput(minor: number, decimals: number): string {
  if (decimals <= 0) return String(minor);
  const divisor = 10 ** decimals;
  return (minor / divisor).toFixed(decimals);
}

export function SettlementDetailModal({
  settlement,
  canEdit,
  fromLabel,
  toLabel,
  onClose,
  onUpdated,
}: {
  settlement: SettlementRecord | null;
  canEdit: boolean;
  fromLabel: string;
  toLabel: string;
  onClose: () => void;
  onUpdated: (message: string, settlement: SettlementRecord) => void;
}) {
  const { editSettlement, deleteSettlement } = useAuth();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busyAction, setBusyAction] = useState<"save" | "delete" | null>(null);
  const busy = busyAction !== null;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editRetryKey, setEditRetryKey] = useState(createRetryKey);
  const [deleteRetryKey, setDeleteRetryKey] = useState(createRetryKey);

  useEffect(() => {
    if (!settlement) return;
    const def = getCurrencyDefinition(settlement.currency);
    setAmount(minorToDecimalInput(settlement.amountMinor, def?.minorUnits ?? 2));
    setNote(settlement.note ?? "");
    setConfirmDelete(false);
    setError(null);
    setEditRetryKey(createRetryKey());
    setDeleteRetryKey(createRetryKey());
  }, [settlement]);

  useBackDismiss(Boolean(settlement), onClose, !busy);
  useEscapeKey(Boolean(settlement) && !busy, onClose);

  if (!settlement) return null;

  const isDeleted = settlement.status === "deleted";
  const editable = canEdit && !isDeleted;
  const currencyDef = getCurrencyDefinition(settlement.currency);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!settlement) return;
    setError(null);

    const amountMinor = parseDecimalToMinorUnits(amount, settlement.currency);
    if (amountMinor === null) {
      setError(`Enter a valid positive amount in ${settlement.currency}.`);
      return;
    }

    const trimmedNote = note.trim();
    const nextNote = trimmedNote.length > 0 ? trimmedNote : null;
    if (amountMinor === settlement.amountMinor && nextNote === (settlement.note ?? null)) {
      onClose();
      return;
    }

    setBusyAction("save");
    try {
      const result = await editSettlement({
        settlementId: settlement.settlementId,
        expectedVersion: settlement.version ?? 1,
        amountMinor,
        note: nextNote,
        retryKey: editRetryKey,
      });
      onUpdated(result.receiptText, result.settlement);
      onClose();
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDelete() {
    if (!settlement) return;
    setError(null);
    setBusyAction("delete");
    try {
      const result = await deleteSettlement({
        settlementId: settlement.settlementId,
        expectedVersion: settlement.version ?? 1,
        retryKey: deleteRetryKey,
      });
      onUpdated(result.receiptText, result.settlement);
      onClose();
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settlement-detail-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--bm-surface-subtle)] text-[var(--bm-positive)]"
            >
              <Banknote size={20} strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <h2 id="settlement-detail-title" className="text-base font-bold leading-snug wrap-anywhere">
                {fromLabel} paid {toLabel}
                {isDeleted ? (
                  <span className="ml-2 text-xs font-semibold text-[var(--bm-negative)]">[Undone]</span>
                ) : null}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--bm-text-muted)]">
                <time dateTime={settlement.settlementDate}>
                  {displayExpenseTime(settlement.settlementDate, true)}
                </time>
                {" · "}
                {settlement.currency}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close repayment details"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-negative)]"
          >
            {error}
          </div>
        ) : null}

        {editable ? (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="edit-settlement-amount"
                className="block text-xs font-semibold text-[var(--bm-text)]"
              >
                Amount ({currencyDef?.symbol ?? settlement.currency} {settlement.currency})
              </label>
              <input
                autoComplete="off"
                id="edit-settlement-amount"
                type="search"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setEditRetryKey(createRetryKey());
                }}
                disabled={busy}
                className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-settlement-note"
                className="block text-xs font-semibold text-[var(--bm-text)]"
              >
                Note / description
              </label>
              <input
                autoComplete="off"
                id="edit-settlement-note"
                type="search"
                maxLength={240}
                placeholder="Optional note (e.g. UPI, cash)"
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setEditRetryKey(createRetryKey());
                }}
                disabled={busy}
                className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-sm"
              />
            </div>

            {confirmDelete ? (
              <div className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] p-3 space-y-2.5">
                <p className="text-xs text-[var(--bm-text)]">
                  Delete this repayment of{" "}
                  <strong>{formatMinorUnits(settlement.amountMinor, settlement.currency)}</strong>? Balances
                  will be restored.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-busy={busyAction === "delete" || undefined}
                    onClick={() => void handleDelete()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--bm-negative)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === "delete" ? <Spinner size={12} /> : null}
                    <span>{busyAction === "delete" ? "Deleting…" : "Confirm delete"}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <IconButton
                  label="Delete"
                  icon={Trash2}
                  size={15}
                  variant="danger"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onClose}
                    className="rounded-xl border border-[var(--bm-border)] px-3 py-2 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    aria-busy={busyAction === "save" || undefined}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--bm-accent)",
                      color: "var(--bm-on-accent)",
                    }}
                  >
                    {busyAction === "save" ? <Spinner size={12} /> : null}
                    <span>{busyAction === "save" ? "Saving…" : "Save changes"}</span>
                  </button>
                </div>
              </div>
            )}
          </form>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-[var(--bm-surface-subtle)] px-3.5 py-2.5">
              <span className="text-xs text-[var(--bm-text-muted)]">Amount</span>
              <span
                className={`font-bold tabular-nums ${
                  isDeleted ? "line-through text-[var(--bm-text-muted)]" : ""
                }`}
              >
                {formatMinorUnits(settlement.amountMinor, settlement.currency)}
              </span>
            </div>
            {settlement.note ? (
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[var(--bm-text-muted)]">Note</div>
                <p className="text-sm wrap-anywhere">{settlement.note}</p>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
