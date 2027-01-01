import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const build = process.env.GITHUB_RUN_NUMBER || new Date().toISOString().replace(/\D/g, "").slice(0, 14);

export default defineConfig({
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(`v${version} (Build ${build})`),
  },
  server: { proxy: { "/api": "http://127.0.0.1:5000" } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      manifest: false,
      workbox: {
        clientsClaim: true,
        skipWaiting: false,
        importScripts: ["/push.js"],
        globPatterns: ["**/*.{js,css,html,png,svg,woff2,json,webmanifest}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/oauth\//, /^\/mcp/, /^\/\.well-known\//, /^\/__\//],
        runtimeCaching: [
          {
            // Immutable versioned avatar URLs can be cached safely for offline
            // reuse. Keep this narrow rule before the broader NetworkOnly rule.
            urlPattern: ({ url }) =>
              (url.hostname === "firebasestorage.googleapis.com" || url.port === "9199") &&
              (url.pathname.includes("/o/avatars%2F") || url.pathname.includes("/o/avatars/")),
            handler: "CacheFirst",
            options: {
              cacheName: "billmates-avatars",
              cacheableResponse: {
                statuses: [0, 200],
              },
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 30 * 24 * 60 * 60,
                purgeOnQuotaError: true,
              },
            },
          },
          {
            // Let the browser own Firestore's long-lived streams. Even a
            // NetworkOnly fetch can keep the old worker alive during an update.
            urlPattern: ({ url }) =>
              url.hostname !== "firestore.googleapis.com" &&
              url.port !== "8080" &&
              (url.pathname.startsWith("/api/") ||
                url.pathname.startsWith("/oauth/") ||
                url.pathname.startsWith("/mcp") ||
                url.pathname.startsWith("/__/") ||
                url.hostname.includes("googleapis.com") ||
                url.port === "5001" ||
                url.port === "9099" ||
                url.port === "9199"),
            handler: "NetworkOnly",
          },
        ],
      },
    }),
  ],
});
