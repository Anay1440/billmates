import { ExternalLink, Link2Off, RefreshCw } from "lucide-react";
import { IconButton, Spinner } from "../common/ActionButton";
import { AssistantSetup } from "../components/AssistantSetup";
import { assistantLinks } from "./assistantLinks";
import type { SettingsPageModel } from "./useSettingsPageModel";

export function AssistantSettings({ model }: { model: SettingsPageModel }) {
  const { loadingConnections, connectionError, connections, revokingId, handleRevokeConnection } = model;
  return (
    <div className="space-y-4">
      <section
        aria-labelledby="settings-connected-apps-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 id="settings-connected-apps-heading" className="text-base font-bold">
              Connected apps (MCP)
            </h1>
            <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
              Inspect connected AI assistants, their permissions and allowed groups, and revoke access at any
              time.
            </p>
          </div>
          <IconButton
            label="Refresh connections"
            icon={RefreshCw}
            size={15}
            disabled={loadingConnections || !!revokingId}
            loading={loadingConnections}
            onClick={model.refreshConnections}
          />
        </div>

        {connectionError && <p role="alert">{connectionError}</p>}
        {loadingConnections && !connections.length ? (
          <p role="status" className="mt-4 text-sm text-[var(--bm-text-muted)]">
            Loading connections…
          </p>
        ) : connections.length === 0 ? (
          connectionError ? null : (
            <p className="mt-4 text-sm text-[var(--bm-text-muted)]">No assistants connected yet.</p>
          )
        ) : (
          <ul className="mt-4 divide-y divide-[var(--bm-border)] rounded-xl border border-[var(--bm-border)]">
            {connections.map((conn) => (
              <li key={conn.grantId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{conn.clientName}</span>
                    <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bm-text-muted)]">
                      {conn.scopes.includes("mcp:write") ? "Read & write" : "Read-only"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        conn.status === "active"
                          ? "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                          : "bg-[var(--bm-surface-subtle)] text-[var(--bm-text-muted)]"
                      }`}
                    >
                      {conn.status === "active" ? "Active" : "Revoked"}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--bm-text-muted)]">
                    {conn.groupAccessMode === "all"
                      ? "All groups"
                      : `Groups: ${conn.allowedGroupNames.join(", ") || conn.allowedGroupIds.join(", ")}`}{" "}
                    ·{" "}
                    {conn.lastUsedAt
                      ? `Last used ${new Date(conn.lastUsedAt).toLocaleDateString()}`
                      : "Not used yet"}
                  </div>
                </div>
                {conn.status === "active" ? (
                  <IconButton
                    label="Revoke"
                    icon={Link2Off}
                    size={15}
                    variant="danger"
                    disabled={!!revokingId || loadingConnections}
                    loading={revokingId === conn.grantId}
                    onClick={() => void handleRevokeConnection(conn.grantId)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {model.hasMoreConnections && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingConnections || !!revokingId}
              aria-busy={loadingConnections || undefined}
              onClick={model.loadMoreConnections}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
            >
              {loadingConnections ? <Spinner size={13} /> : null}
              <span>Load more connections</span>
            </button>
          </div>
        )}
      </section>

      <section
        aria-labelledby="settings-add-connected-app-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
      >
        <h2 id="settings-add-connected-app-heading" className="text-base font-bold">
          Add another connected app
        </h2>
        <AssistantSetup>
          Copy the server URL for Gemini or ChatGPT. Claude can fill it in for you.
          Review your groups and permissions before approving access.
        </AssistantSetup>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {assistantLinks(window.location.origin).map(({ name, icon, href }) => (
            <a
              key={name}
              href={href}
              tabIndex={0}
              target="_blank"
              rel="noopener noreferrer"
              className="relative flex flex-col items-center gap-1.5 rounded-xl border border-[var(--bm-border)] py-3 text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)] sm:text-sm"
            >
              <img src={`/assistants/${icon}.svg`} alt="" className="size-8 rounded-lg bg-white p-1" />
              <span>
                <span className="sr-only">Open </span>
                {name}
              </span>
              <ExternalLink
                aria-hidden="true"
                size={12}
                className="absolute right-1.5 top-1.5 text-[var(--bm-text-muted)]"
              />
            </a>
          ))}
        </div>
        <p className="mt-2 text-xs text-[var(--bm-text-muted)]">
          If setup is missing in the app, try the website on a computer. Availability varies by account and region.
        </p>
      </section>
    </div>
  );
}
