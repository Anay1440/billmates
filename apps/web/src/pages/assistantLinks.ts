function webSetup(url: string, android: boolean) {
  if (!android) return url;
  // Ask Chrome to handle the URL even when an assistant claims its domain.
  const destination = url.slice("https://".length);
  return `intent://${destination}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

export function assistantLinks(origin: string, userAgent = "", touchPoints = 0) {
  const android = /Android/i.test(userAgent);
  const ios = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
  const endpoint = new URL("/mcp", origin).href;
  const claude = new URL("https://claude.ai/customize/connectors");
  claude.searchParams.set("modal", "add-custom-connector");
  claude.searchParams.set("connectorName", "BillMates");
  claude.searchParams.set("connectorUrl", endpoint);

  const gemini = webSetup(
    `https://gemini.google.com/customize/connectors?mcp_url=${encodeURIComponent(endpoint).replace("%3A", ":")}`,
    android,
  );
  // ChatGPT's Apple app-site association excludes this fragment from universal links.
  const chatgpt = webSetup(ios ? "https://chatgpt.com/plugins#no_universal_links" : "https://chatgpt.com/plugins", android);
  let claudeLink = claude.href;
  if (android) {
    const fallback = encodeURIComponent(claude.href);
    claudeLink = `intent://claude.ai/new#Intent;scheme=https;package=com.anthropic.claude;S.browser_fallback_url=${fallback};end`;
  } else if (ios) {
    claudeLink = "https://claude.ai/settings/connectors";
  }

  return [
    { name: "Gemini", icon: "gemini-color", href: gemini, target: android ? "_self" : "_blank" },
    { name: "ChatGPT", icon: "openai", href: chatgpt, target: android ? "_self" : "_blank" },
    { name: "Claude", icon: "claude-color", href: claudeLink, target: android || ios ? "_self" : "_blank", setup: claude.href },
    { name: "Muse", icon: "muse", href: "https://muse.ai/chat", target: "_blank" },
    {
      name: "WhatsApp",
      icon: "whatsapp",
      href: android || ios ? "whatsapp://" : "https://web.whatsapp.com/",
      target: android || ios ? "_self" : "_blank",
    },
  ] as const;
}
