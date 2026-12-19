import { useEffect, useRef } from "react";
import { ExternalLink, X } from "lucide-react";
import { AssistantIcon } from "../common/AssistantIcon";
import { CopyableUrlField } from "../common/CopyableUrlField";
import { useBackDismiss } from "../common/useBackDismiss";
import { useEscapeKey } from "../common/useEscapeKey";
import type { AssistantDetail } from "../pages/assistantDetails";

export interface AssistantSetupLink {
  name: AssistantDetail["name"];
  icon: string;
  href: string;
  target: string;
  setup?: string;
}

export function getRedirectMode(link: AssistantSetupLink): "app" | "web" {
  if (link.name === "WhatsApp") {
    return link.href.startsWith("whatsapp:") ? "app" : "web";
  }
  if (link.name === "Claude") {
    return link.href.startsWith("intent://claude.ai") || link.href.includes("/settings/connectors")
      ? "app"
      : "web";
  }
  return "web";
}

export function AssistantSetupDialog({
  open,
  link,
  detail,
  endpoint,
  onClose,
}: {
  open: boolean;
  link: AssistantSetupLink | null;
  detail: AssistantDetail | null;
  endpoint: string;
  onClose: () => void;
}) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
  }, [open]);

  useBackDismiss(open, onClose, true);
  useEscapeKey(open, onClose);

  if (!open || !link || !detail) return null;

  const mode = getRedirectMode(link);
  const webFallback = link.setup && link.setup !== link.href ? link.setup : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="assistant-setup-dialog-title"
        aria-describedby="assistant-setup-dialog-desc"
        className="w-full max-w-md rounded-t-2xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] p-6 shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <AssistantIcon icon={link.icon} className="size-8 shrink-0" />
            <div>
              <h2 id="assistant-setup-dialog-title" className="text-base font-bold">
                Set up {link.name}
              </h2>
              <span className="mt-0.5 inline-block rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                {mode === "app" ? "Opens app" : "Opens web page"}
              </span>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            aria-label="Close setup dialog"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--bm-border)] hover:bg-[var(--bm-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
          >
            <X size={16} />
          </button>
        </div>

        <p
          id="assistant-setup-dialog-desc"
          className="mt-3 text-sm text-[var(--bm-text-muted)]"
        >
          {detail.setupDescription(mode)}
        </p>

        {detail.needsServerUrl ? (
          <CopyableUrlField
            id="assistant-setup-dialog-url"
            label="Server URL"
            value={endpoint}
            copyLabel="Copy server URL"
            copiedLabel="Server URL copied"
            manualCopyMessage="Select the server URL above and copy it manually."
            className="mt-4"
          />
        ) : null}

        {detail.note ? (
          <p className="mt-3 text-xs text-[var(--bm-text-muted)]">
            {detail.note}
            {link.name === "WhatsApp" ? (
              <>
                {" "}
                Try the Muse app or{" "}
                <a
                  href="https://faq.whatsapp.com/1516007700293140"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[var(--bm-accent)] underline underline-offset-4"
                >
                  check setup on your primary phone
                </a>
                .
              </>
            ) : null}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-[var(--bm-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
          >
            Cancel
          </button>
          <a
            href={link.href}
            target={link.target}
            rel="noopener noreferrer"
            onClick={onClose}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            <span>{detail.primaryLabel(mode)}</span>
            <ExternalLink aria-hidden="true" size={14} />
          </a>
        </div>

        {webFallback ? (
          <div className="mt-3 border-t border-[var(--bm-border)] pt-3 text-center sm:text-right">
            <a
              href={webFallback}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--bm-accent)] underline underline-offset-4"
            >
              Set up {link.name} on the web <ExternalLink aria-hidden="true" size={12} />
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
}
