export function assistantLinks(origin: string) {
  const claude = new URL("https://claude.ai/customize/connectors");
  claude.searchParams.set("modal", "add-custom-connector");
  claude.searchParams.set("connectorName", "BillMates");
  claude.searchParams.set("connectorUrl", new URL("/mcp", origin).href);

  return [
    { name: "Gemini", icon: "gemini-color", href: "https://gemini.google.com/apps" },
    { name: "ChatGPT", icon: "openai", href: "https://chatgpt.com/plugins" },
    { name: "Claude", icon: "claude-color", href: claude.href },
  ] as const;
}
