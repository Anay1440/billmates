import { expect, test } from "vitest";
import { assistantLinks } from "../../apps/web/src/pages/assistantLinks";

test("only Claude receives the public MCP endpoint, without page state", () => {
  const [gemini, chatgpt, claude] = assistantLinks("https://ledger.example:8443/app/settings?code=private#apps");
  expect(gemini.href).toBe("https://gemini.google.com/apps");
  expect(chatgpt.href).toBe("https://chatgpt.com/plugins");
  const url = new URL(claude.href);
  expect(url.origin + url.pathname).toBe("https://claude.ai/customize/connectors");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    modal: "add-custom-connector",
    connectorName: "BillMates",
    connectorUrl: "https://ledger.example:8443/mcp",
  });
});
