import { expect, test } from "vitest";
import { assistantLinks } from "../../apps/web/src/pages/assistantLinks";

const geminiPath = "gemini.google.com/customize/connectors?mcp_url=https:%2F%2Fbillmates.web.app%2Fmcp";

test("Gemini and Claude receive the public MCP endpoint without page state", () => {
  const [gemini, chatgpt, claude] = assistantLinks("https://ledger.example:8443/app/settings?code=private#apps");
  expect(new URL(gemini.href).searchParams.get("mcp_url")).toBe("https://ledger.example:8443/mcp");
  expect(assistantLinks("https://billmates.web.app")[0].href).toBe("https://" + geminiPath);
  expect(chatgpt.href).toBe("https://chatgpt.com/plugins");
  const url = new URL(claude.href);
  expect(url.origin + url.pathname).toBe("https://claude.ai/customize/connectors");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    modal: "add-custom-connector",
    connectorName: "BillMates",
    connectorUrl: "https://ledger.example:8443/mcp",
  });
});

test("Android targets Chrome for web setup and the Claude app for Claude", () => {
  const origin = "https://billmates.web.app";
  const [gemini, chatgpt, claude] = assistantLinks(origin, "Android Chrome/130");
  for (const [link, path] of [[gemini, geminiPath], [chatgpt, "chatgpt.com/plugins"]] as const) {
    expect(link.href).toBe(
      `intent://${path}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent("https://" + path)};end`,
    );
  }
  expect(claude.href).toBe(
    "intent://claude.ai/new#Intent;scheme=https;package=com.anthropic.claude;S.browser_fallback_url=" +
      encodeURIComponent(assistantLinks(origin)[2].href) + ";end",
  );
});

test.each(["iPhone", "iPad", "Macintosh"])("keeps Gemini and ChatGPT on the web on touch %s", (ua) => {
  const [gemini, chatgpt, claude] = assistantLinks("https://ledger.example", ua, 5);
  expect(gemini.href).toBe("https://gemini.google.com/customize/connectors?mcp_url=https:%2F%2Fledger.example%2Fmcp");
  expect(chatgpt.href).toBe("https://chatgpt.com/plugins#no_universal_links");
  expect(claude.href).toBe("https://claude.ai/settings/connectors");
  expect(new URL(claude.setup).searchParams.get("connectorUrl")).toBe("https://ledger.example/mcp");
});

test.each(["Android", "iPhone", "desktop"])("Muse shortcuts keep page data private on %s", (ua) => {
  const [, , , muse, whatsapp] = assistantLinks("https://ledger.example/settings?code=private#apps", ua);
  expect(muse.href).toBe("https://muse.ai/chat");
  expect(whatsapp.href).toBe(ua === "desktop" ? "https://web.whatsapp.com/" : "whatsapp://");
});
