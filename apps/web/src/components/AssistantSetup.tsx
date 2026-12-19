import { useState } from "react";

export function AssistantSetup() {
  const endpoint = new URL("/mcp", window.location.origin).href;
  const [message, setMessage] = useState("");

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(endpoint);
      setMessage("Server URL copied.");
    } catch {
      setMessage("Select the server URL above and copy it manually.");
    }
  }

  return (
    <>
      <p className="mt-1.5 text-sm text-[var(--bm-text-muted)]">
        In an assistant that supports the Model Context Protocol (MCP), add this
        remote server. Sign in to BillMates and review the groups and
        permissions before you approve.
      </p>
      <label className="mt-3 block text-sm font-semibold">
        Server URL
        <input
          readOnly
          value={endpoint}
          onFocus={(event) => event.target.select()}
          className="mt-1 w-full rounded-lg bg-[var(--bm-surface-subtle)] p-2 text-sm font-normal"
        />
      </label>
      <button
        type="button"
        onClick={copyAddress}
        className="min-h-11 cursor-pointer text-sm font-bold text-[var(--bm-accent)] underline underline-offset-4"
      >
        Copy server URL
      </button>
      <p role="status" className="text-sm">
        {message}
      </p>
      {location.protocol !== "https:" && (
        <p className="text-sm">
          For a remote assistant, open your public HTTPS site and copy its URL
          here.
        </p>
      )}
    </>
  );
}
