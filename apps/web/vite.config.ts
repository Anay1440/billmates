import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

const logo = new URL("../../CroppedBillMates.png", import.meta.url);

export default defineConfig({
  server: { proxy: { "/api": "http://127.0.0.1:5000" } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: false,
      includeAssets: [
        "CroppedBillMates.png",
        "appicon.png",
        "apple-touch-icon.png",
        "icon-192.png",
        "icon-512.png",
        "manifest.webmanifest",
      ],
      workbox: {
        importScripts: ["/push.js"],
        globPatterns: ["**/*.{js,css,html,png,svg,woff2,json}"],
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
    {
      name: "billmates-logo",
      configureServer(server) {
        server.middlewares.use("/CroppedBillMates.png", (_, response) => {
          response.setHeader("Content-Type", "image/png");
          response.end(readFileSync(logo));
        });
      },
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "CroppedBillMates.png",
          source: readFileSync(logo),
        });
      },
    },
  ],
});
