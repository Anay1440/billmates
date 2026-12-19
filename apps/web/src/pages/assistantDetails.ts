export type AssistantName = "Gemini" | "ChatGPT" | "Claude" | "Muse" | "WhatsApp";

export interface AssistantDetail {
  name: AssistantName;
  summary: string;
  instructions: readonly string[];
  supported: readonly string[];
  notSupported: readonly string[];
  needsServerUrl: boolean;
  setupDescription: (mode: "app" | "web") => string;
  primaryLabel: (mode: "app" | "web") => string;
  note?: string;
}

export const ASSISTANT_DETAILS: Record<AssistantName, AssistantDetail> = {
  Gemini: {
    name: "Gemini",
    summary: "Connect BillMates through Gemini's web connector settings with a prefilled URL.",
    instructions: [
      "Click Set up Gemini below to open the setup prompt.",
      "Choose Open Gemini web setup to go to Customize → Connectors.",
      "Sign in to Gemini if prompted. The BillMates server URL is prefilled in the connector field.",
      "If the field is empty after sign-in, paste the server URL copied from above.",
      "Approve access in BillMates and choose your groups and permissions.",
    ],
    supported: [
      "Prefilled connector setup link with your current BillMates server URL.",
      "OAuth sign-in with read-only or read & write permissions.",
      "Group-scoped access to expenses, balances, comments, and schedules.",
    ],
    notSupported: [
      "Opening setup directly inside the native Gemini mobile app.",
      "Accounts or regions where Google restricts custom connectors.",
      "Verified live personal-account compatibility (pending post-deployment test).",
    ],
    needsServerUrl: true,
    setupDescription: () =>
      "You will be redirected to Gemini's web connector setup page with your BillMates server URL prefilled.",
    primaryLabel: () => "Open Gemini web setup",
    note: "If setup controls are missing on mobile, request the desktop site in your browser or use a computer.",
  },
  ChatGPT: {
    name: "ChatGPT",
    summary: "Add BillMates as a custom remote MCP server from ChatGPT Plugins on the web.",
    instructions: [
      "Copy the BillMates server URL above (or inside the setup pop-up).",
      "Click Set up ChatGPT below and continue to ChatGPT Plugins.",
      "Choose Add custom MCP server and paste the BillMates server URL.",
      "Sign in to BillMates and approve your requested groups and permissions.",
    ],
    supported: [
      "Custom remote MCP server setup on the web.",
      "OAuth sign-in with read-only or read & write permissions.",
      "Receipt file uploads from chat (JPEG, PNG, GIF, WebP, or PDF up to 10 MB).",
    ],
    notSupported: [
      "Prefilled setup links; the server URL must be pasted manually.",
      "Opening setup directly inside the native ChatGPT mobile app.",
      "Verified live personal-account compatibility and file transfer (pending deployment).",
    ],
    needsServerUrl: true,
    setupDescription: () =>
      "You will be redirected to ChatGPT Plugins in your browser. Paste the server URL to add BillMates as a custom MCP server.",
    primaryLabel: () => "Open ChatGPT web setup",
    note: "If setup controls are missing on mobile, request the desktop site in your browser or use a computer.",
  },
  Claude: {
    name: "Claude",
    summary: "Connect BillMates via the Claude app on mobile or a prefilled connector form on the web.",
    instructions: [
      "Click Set up Claude below to open the setup prompt.",
      "Continue to the Claude app (on supported mobile devices) or web setup.",
      "In web setup, check that BillMates and your server URL are prefilled.",
      "If sign-in clears the prefilled fields, add a custom web connector manually with the server URL.",
      "Sign in to BillMates and approve your group access and permissions.",
    ],
    supported: [
      "Prefilled web setup link with the BillMates name and server URL.",
      "App redirect on Android/iOS where supported, with a web setup fallback.",
      "OAuth sign-in with read-only or read & write permissions.",
    ],
    notSupported: [
      "Guaranteed in-app connector setup controls on all mobile versions.",
      "Verified live personal-account compatibility (pending post-deployment test).",
    ],
    needsServerUrl: true,
    setupDescription: (mode) =>
      mode === "app"
        ? "You will be redirected to the Claude app. You can also choose web setup if you prefer the prefilled browser form."
        : "You will be redirected to Claude's web connector dialog with BillMates and your server URL prefilled.",
    primaryLabel: (mode) => (mode === "app" ? "Open Claude app" : "Open Claude web setup"),
  },
  Muse: {
    name: "Muse",
    summary: "Ask Muse in chat to create a custom MCP connector using your BillMates server URL.",
    instructions: [
      "Copy the BillMates server URL above (or inside the setup pop-up).",
      "Click Set up Muse below and continue to Muse chat.",
      "Ask: “Can you add BillMates as a custom MCP connector?” and paste the server URL.",
      "Sign in to BillMates when prompted and approve your permissions and groups.",
    ],
    supported: [
      "Direct shortcut to Muse chat where supported.",
      "Custom MCP connector creation by pasting the BillMates server URL.",
    ],
    notSupported: [
      "Prefilled setup links; you must paste the server URL in chat.",
      "Verified live BillMates compatibility.",
      "Accounts where Muse is not enabled.",
    ],
    needsServerUrl: true,
    setupDescription: () =>
      "You will be redirected to Muse chat in your browser. Paste your BillMates server URL and ask Muse to add it as a custom connector.",
    primaryLabel: () => "Open Muse web chat",
  },
  WhatsApp: {
    name: "WhatsApp",
    summary: "Reach your Muse conversation inside WhatsApp to connect BillMates.",
    instructions: [
      "Click Set up WhatsApp below to open the app on mobile or WhatsApp Web on desktop.",
      "Look for your Muse conversation in WhatsApp.",
      "Ask Muse to add BillMates as a custom MCP connector and paste your server URL.",
      "If you do not see Muse, try the Muse app or check setup on your primary phone.",
    ],
    supported: [
      "Opens the WhatsApp app on mobile or WhatsApp Web on desktop.",
      "Entry point to your existing Muse conversation if enabled on your account.",
    ],
    notSupported: [
      "Direct MCP integration inside WhatsApp without Muse.",
      "Checking whether Muse is enabled for your account.",
      "Jumping directly to a personal Muse chat or prefilling setup.",
    ],
    needsServerUrl: true,
    setupDescription: (mode) =>
      mode === "app"
        ? "You will be redirected to the WhatsApp app. Open your Muse chat there to add BillMates."
        : "You will be redirected to WhatsApp Web in your browser. Open your Muse chat there to add BillMates.",
    primaryLabel: (mode) => (mode === "app" ? "Open WhatsApp app" : "Open WhatsApp Web"),
    note: "Open WhatsApp and look for your Muse chat. If you don’t see it, Muse may not be enabled for your account yet.",
  },
};
