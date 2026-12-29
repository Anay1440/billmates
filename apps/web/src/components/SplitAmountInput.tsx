import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { calculateExpenseMinor, formatMinorUnits, type CurrencyCode } from "@billmates/core";
import { formatMinorInput } from "../common/AddExpenseSheetShared";

type Props = {
  label: string;
  value: string;
  change: (value: string) => void;
  currency: CurrencyCode;
  className: string;
  arithmetic?: boolean;
};

// Keep the native number keyboard and share one strip outside the scrolling people list.
export function SplitAmountInput({ label, value, change, currency, className, arithmetic = true }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const blurTimer = useRef<number | null>(null);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useEffect(() => {
    return () => {
      if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    };
  }, []);
  const result = arithmetic && /[+*/×÷−()-]/.test(value) ? calculateExpenseMinor(value, currency) : null;
  function apply() {
    if (result !== null) change(formatMinorInput(result, currency));
  }
  function insert(operator: string) {
    const field = input.current;
    if (!field) return;
    const start = field.selectionStart ?? value.length;
    const end = field.selectionEnd ?? start;
    const next = value.slice(0, start) + operator + value.slice(end);
    change(next);
    requestAnimationFrame(() => {
      if (document.activeElement === field && field.value === next)
        field.setSelectionRange(start + 1, start + 1);
    });
  }
  return (
    <>
      <input
        type="search"
        autoComplete="off"
        inputMode="decimal"
        placeholder="0"
        ref={input}
        aria-label={label}
        className={className}
        value={value}
        onChange={(e) => change(e.target.value)}
        onFocus={(e) => {
          if (!arithmetic) return;
          if (blurTimer.current !== null) {
            window.clearTimeout(blurTimer.current);
            blurTimer.current = null;
          }
          setBar(e.currentTarget.form?.querySelector<HTMLElement>("[data-arithmetic-bar]") ?? null);
          requestAnimationFrame(() => input.current?.scrollIntoView({ block: "center" }));
        }}
        onBlur={() => {
          // Defer hiding so buttons below the scroll area do not shift before click fires.
          blurTimer.current = window.setTimeout(() => {
            blurTimer.current = null;
            setBar(null);
          }, 180);
          apply();
        }}
        onKeyDown={(e) => {
          if (arithmetic && (e.key === "=" || (e.key === "Enter" && result !== null))) {
            e.preventDefault();
            apply();
          }
        }}
      />
      {bar &&
        createPortal(
          <div
            role="group"
            aria-label="Arithmetic"
            className="flex items-center gap-1 border-t border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3 py-1 shadow-sm"
          >
            {["+", "−", "×", "÷", "="].map((op) => (
              <button
                type="button"
                key={op}
                tabIndex={-1}
                disabled={op === "=" && result === null}
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (op === "=" ? apply() : insert(op))}
                className={
                  "min-h-10 min-w-0 truncate rounded-lg bg-[var(--bm-surface)] px-1 font-semibold tabular-nums text-[var(--bm-accent)] disabled:opacity-40 " +
                  (op === "=" ? "flex-[2] text-sm" : "flex-1 text-lg")
                }
              >
                {op === "=" && result !== null ? "= " + formatMinorUnits(result, currency) : op}
              </button>
            ))}
          </div>,
          bar,
        )}
    </>
  );
}
