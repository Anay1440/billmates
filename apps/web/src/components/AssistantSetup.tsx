import type { ReactNode } from "react";
import { CopyableUrlField } from "../common/CopyableUrlField";

export function AssistantSetup({ children }: { children?: ReactNode }) {
  const endpoint = new URL("/mcp", window.location.origin).href;

  return (
    <>
      <p className="mt-1.5 text-sm text-[var(--bm-text-muted)]">
        {children ?? "In an assistant that supports the Model Context Protocol (MCP), add this remote server. Sign in to BillMates and review the groups and permissions before you approve."}
      </p>
      <CopyableUrlField
        id="mcp-server-url"
        label="Server URL"
        value={endpoint}
        copyLabel="Copy server URL"
        copiedLabel="Server URL copied"
        manualCopyMessage="Select the server URL above and copy it manually."
        className="mt-3"
      />
      {location.protocol !== "https:" && (
        <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
          For a remote assistant, open your public HTTPS site and copy its URL
          here.
        </p>
      )}
    </>
  );
}
