import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  server: { proxy: { "/api": "http://127.0.0.1:5000" } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: false,
      workbox: {
        importScripts: ["/push.js"],
        globPatterns: ["**/*.{js,css,html,png,svg,woff2,json,webmanifest}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/oauth\//,
          /^\/mcp/,
          /^\/\.well-known\//,
          /^\/__\//,
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith("/api/") ||
              url.pathname.startsWith("/oauth/") ||
              url.pathname.startsWith("/mcp") ||
              url.pathname.startsWith("/__/") ||
              url.hostname.includes("googleapis.com") ||
              url.port === "5001" ||
              url.port === "8080" ||
              url.port === "9099" ||
              url.port === "9199",
            handler: "NetworkOnly",
          },
        ],
      },
    }),
  ],
});
