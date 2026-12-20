import { useEffect, useRef } from "react";
import { useBackDismiss } from "./useBackDismiss";
import { useEscapeKey } from "./useEscapeKey";
import { AlertTriangle, X } from "lucide-react";
import { Spinner } from "./ActionButton";

export function ConfirmDialog({
  open,
  role = "alertdialog",
  title,
  description,
  confirmLabel,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  role?: "dialog" | "alertdialog";
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();
  }, [open]);

  useBackDismiss(open, onCancel, !busy);
  useEscapeKey(open && !busy, onCancel);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div
        role={role}
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bm-surface-subtle)] text-[var(--bm-negative)]">
              <AlertTriangle size={18} aria-hidden="true" />
            </span>
            <h2 id="confirm-dialog-title" className="text-base font-bold">
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close confirmation"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <p
          id="confirm-dialog-desc"
          className="mt-3 text-sm text-[var(--bm-text-muted)]"
        >
          {description}
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs text-[var(--bm-negative)]"
          >
            {error}
          </div>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-[var(--bm-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={onConfirm}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--bm-negative)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            {busy ? <Spinner size={14} /> : null}
            <span>{busy ? "Processing…" : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
