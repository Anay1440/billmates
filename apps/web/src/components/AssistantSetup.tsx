import { type ReactNode, useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export function AssistantSetup({ children }: { children?: ReactNode }) {
  const endpoint = new URL("/mcp", window.location.origin).href;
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
    textarea.value = endpoint;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.top = "0";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, endpoint.length);
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      document.body.removeChild(textarea);
    }
  }

  async function copyAddress() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(endpoint);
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
    setErrorMessage("Select the server URL above and copy it manually.");
  }

  return (
    <>
      <p className="mt-1.5 text-sm text-[var(--bm-text-muted)]">
        {children ?? "In an assistant that supports the Model Context Protocol (MCP), add this remote server. Sign in to BillMates and review the groups and permissions before you approve."}
      </p>
      <div className="mt-3">
        <label htmlFor="mcp-server-url" className="block text-sm font-semibold">
          Server URL
        </label>
        <div className="mt-1 flex items-center gap-1 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-1">
          <input
            id="mcp-server-url"
            readOnly
            value={endpoint}
            onFocus={(event) => event.target.select()}
            className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm font-normal outline-none"
          />
          <button
            type="button"
            onClick={copyAddress}
            aria-label={copied ? "Server URL copied" : "Copy server URL"}
            title={copied ? "Copied" : "Copy server URL"}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--bm-text-muted)] transition hover:bg-[var(--bm-surface)] hover:text-[var(--bm-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
          >
            {copied ? (
              <Check size={16} aria-hidden="true" className="text-[var(--bm-accent)]" />
            ) : (
              <Copy size={16} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      {errorMessage ? (
        <p role="status" className="mt-1.5 text-sm text-[var(--bm-text-muted)]">
          {errorMessage}
        </p>
      ) : null}
      {location.protocol !== "https:" && (
        <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
          For a remote assistant, open your public HTTPS site and copy its URL
          here.
        </p>
      )}
    </>
  );
}
