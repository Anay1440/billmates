import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export interface CopyableUrlFieldProps {
  value: string;
  id?: string;
  label?: string;
  ariaLabel?: string;
  copyLabel?: string;
  copiedLabel?: string;
  manualCopyMessage?: string;
  className?: string;
  inputClassName?: string;
}

export function CopyableUrlField({
  value,
  id,
  label,
  ariaLabel,
  copyLabel = "Copy link",
  copiedLabel = "Link copied",
  manualCopyMessage = "Select the link above and copy it manually.",
  className = "",
  inputClassName = "",
}: CopyableUrlFieldProps) {
  const [errorMessage, setErrorMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  function markCopied() {
    setErrorMessage("");
    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 2000);
  }

  function fallbackCopy(): boolean {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.top = "0";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      document.body.removeChild(textarea);
    }
  }

  async function copyValue() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        markCopied();
        return;
      }
    } catch {
      // Fall back to execCommand below.
    }

    if (fallbackCopy()) {
      markCopied();
      return;
    }

    setCopied(false);
    setErrorMessage(manualCopyMessage);
  }

  return (
    <div className={className}>
      {label && id ? (
        <label htmlFor={id} className="block text-sm font-semibold">
          {label}
        </label>
      ) : null}
      <div
        className={`${label && id ? "mt-1 " : ""}flex items-center gap-1 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-1`}
      >
        <input
          id={id}
          type="text"
          readOnly
          aria-label={ariaLabel}
          value={value}
          onFocus={(event) => event.target.select()}
          className={`min-w-0 flex-1 bg-transparent px-2 py-1.5 font-normal outline-none ${inputClassName || "text-sm"}`}
        />
        <button
          type="button"
          onClick={copyValue}
          aria-label={copied ? copiedLabel : copyLabel}
          title={copied ? "Copied" : copyLabel}
          className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--bm-text-muted)] transition hover:bg-[var(--bm-surface)] hover:text-[var(--bm-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
        >
          {copied ? (
            <Check size={16} aria-hidden="true" className="text-[var(--bm-accent)]" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
        </button>
      </div>
      {errorMessage ? (
        <p role="status" className="mt-1.5 text-sm text-[var(--bm-text-muted)]">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
