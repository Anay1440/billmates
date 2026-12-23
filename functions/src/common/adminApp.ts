import { getApps, initializeApp } from "firebase-admin/app";

// Initialize the default app first, even when MCP authentication runs before a tool.
export const app = getApps().find((entry) => entry.name === "[DEFAULT]") ?? initializeApp();
