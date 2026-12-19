import { useRef, useState, type KeyboardEvent } from "react";
import { CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { AssistantIcon } from "../common/AssistantIcon";
import { AssistantSetup } from "./AssistantSetup";
import {
  AssistantSetupDialog,
  getRedirectMode,
  type AssistantSetupLink,
} from "./AssistantSetupDialog";
import { ASSISTANT_DETAILS, type AssistantName } from "../pages/assistantDetails";
import { assistantLinks } from "../pages/assistantLinks";

export function AssistantSetupTabs() {
  const origin = window.location.origin;
  const endpoint = new URL("/mcp", origin).href;
  const links: readonly AssistantSetupLink[] = assistantLinks(
    origin,
    navigator.userAgent,
    navigator.maxTouchPoints,
  );
  const [selectedName, setSelectedName] = useState<AssistantName>("Gemini");
  const [setupOpen, setSetupOpen] = useState(false);
  const tabRefs = useRef<Partial<Record<AssistantName, HTMLButtonElement | null>>>({});

  const selectedIndex = Math.max(
    0,
    links.findIndex((item) => item.name === selectedName),
  );
  const activeLink = links[selectedIndex] ?? links[0]!;
  const activeDetail = ASSISTANT_DETAILS[activeLink.name];
  const redirectMode = getRedirectMode(activeLink);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % links.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + links.length) % links.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = links.length - 1;
    if (nextIndex === null) return;
    const next = links[nextIndex];
    if (!next) return;
    event.preventDefault();
    setSelectedName(next.name);
    tabRefs.current[next.name]?.focus();
  }

  return (
    <>
      <section
        aria-labelledby="settings-add-connected-app-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
      >
        <h2 id="settings-add-connected-app-heading" className="text-base font-bold">
          Add another connected app
        </h2>
        <AssistantSetup>
          Choose an assistant below to see setup steps, what is supported, and what is not.
          Review your groups and permissions before approving access.
        </AssistantSetup>

        <div
          role="tablist"
          aria-label="Assistants"
          className="mt-4 flex gap-1.5 overflow-x-auto rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-1.5"
        >
          {links.map((item, index) => {
            const isSelected = item.name === activeLink.name;
            const tabId = `assistant-tab-${item.name.toLowerCase()}`;
            const panelId = `assistant-panel-${item.name.toLowerCase()}`;
            return (
              <button
                key={item.name}
                ref={(el) => {
                  tabRefs.current[item.name] = el;
                }}
                id={tabId}
                type="button"
                role="tab"
                aria-label={item.name}
                title={item.name}
                aria-selected={isSelected}
                aria-controls={panelId}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setSelectedName(item.name)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`flex shrink-0 grow basis-0 cursor-pointer items-center justify-center rounded-lg border px-2 py-2.5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)] ${
                  isSelected
                    ? "border-[var(--bm-accent)] bg-[var(--bm-surface)] text-[var(--bm-text)] shadow-sm"
                    : "border-transparent text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface)] hover:text-[var(--bm-text)]"
                }`}
              >
                <AssistantIcon icon={item.icon} />
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`assistant-panel-${activeLink.name.toLowerCase()}`}
          aria-labelledby={`assistant-tab-${activeLink.name.toLowerCase()}`}
          className="mt-4 space-y-4 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)]/50 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <AssistantIcon icon={activeLink.icon} className="size-8 shrink-0" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold sm:text-base">{activeDetail.name}</h3>
                  <span className="rounded-full border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                    {redirectMode === "app" ? "App setup" : "Web setup"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--bm-text-muted)] sm:text-sm">
                  {activeDetail.summary}
                </p>
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--bm-text-muted)]">
              Instructions
            </h4>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs text-[var(--bm-text)] sm:text-sm">
              {activeDetail.instructions.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5">
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-[var(--bm-positive)]">
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>Supported</span>
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs text-[var(--bm-text-muted)]">
                {activeDetail.supported.map((item) => (
                  <li key={item} className="flex items-start gap-1.5">
                    <span
                      aria-hidden="true"
                      className="mt-1 size-1.5 shrink-0 rounded-full bg-[var(--bm-positive)]"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5">
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-[var(--bm-text-muted)]">
                <XCircle size={14} aria-hidden="true" />
                <span>Not supported</span>
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs text-[var(--bm-text-muted)]">
                {activeDetail.notSupported.map((item) => (
                  <li key={item} className="flex items-start gap-1.5">
                    <span
                      aria-hidden="true"
                      className="mt-1 size-1.5 shrink-0 rounded-full bg-[var(--bm-text-muted)]/60"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {activeDetail.note ? (
            <p className="text-xs text-[var(--bm-text-muted)]">
              {activeDetail.note}
              {activeLink.name === "WhatsApp" ? (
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

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              <span>Set up {activeLink.name}</span>
              <ExternalLink aria-hidden="true" size={14} />
            </button>
            {activeLink.setup && activeLink.setup !== activeLink.href ? (
              <a
                href={activeLink.setup}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--bm-accent)] underline underline-offset-4 sm:text-sm"
              >
                Set up {activeLink.name} on the web <ExternalLink aria-hidden="true" size={13} />
              </a>
            ) : null}
          </div>
        </div>
      </section>

      <AssistantSetupDialog
        open={setupOpen}
        link={activeLink}
        detail={activeDetail}
        endpoint={endpoint}
        onClose={() => setSetupOpen(false)}
      />
    </>
  );
}
