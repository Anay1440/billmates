import { Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Spinner } from "../common/ActionButton";
import { createRetryKey } from "../common/retryKey";
import { formatFirebaseError, useAuth } from "../context/AuthContext";

export interface SavedExpenseUndoTarget {
  readonly operationId: string;
  readonly description: string;
}

export function ExpenseUndoToast({
  target,
  onClear,
}: {
  target: SavedExpenseUndoTarget | null;
  onClear: () => void;
}) {
  const { undoOperation } = useAuth();
  const [status, setStatus] = useState<"idle" | "busy" | "undone">("idle");
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState("");

  useEffect(() => {
    setStatus("idle");
    setError(null);
    setRetryKey(target ? createRetryKey() : "");
  }, [target]);

  useEffect(() => {
    if (!target || status === "busy") return;
    const ms = status === "undone" ? 4000 : 10000;
    const timer = window.setTimeout(onClear, ms);
    return () => window.clearTimeout(timer);
  }, [target, status, onClear]);

  if (!target) return null;

  async function handleUndo() {
    if (!target || status !== "idle") return;
    setStatus("busy");
    setError(null);
    try {
      await undoOperation({
        operationId: target.operationId,
        retryKey: retryKey || undefined,
      });
      setStatus("undone");
    } catch (err) {
      setError(formatFirebaseError(err));
      setStatus("idle");
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-4 py-3 text-sm text-[var(--bm-text)] shadow-lg md:bottom-6"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {status === "undone" ? "Expense change undone" : "Expense saved"}
        </p>
        {error ? (
          <p role="alert" className="mt-0.5 text-xs text-[var(--bm-negative)]">
            {error}
          </p>
        ) : null}
      </div>
      {status !== "undone" ? (
        <button
          type="button"
          onClick={() => void handleUndo()}
          disabled={status === "busy"}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--bm-accent)] hover:bg-[var(--bm-accent-soft)] disabled:opacity-50 cursor-pointer"
        >
          {status === "busy" ? <Spinner size={12} /> : <Undo2 size={14} aria-hidden="true" />}
          <span>Undo</span>
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={onClear}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
      >
        <X size={15} />
      </button>
    </div>
  );
}
