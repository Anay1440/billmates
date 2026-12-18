import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
const logo = new URL("../../CroppedBillMates.png", import.meta.url);
export default defineConfig({
  server: { proxy: { "/api": "http://127.0.0.1:5000" } },
  plugins: [
    react(),
    tailwindcss(),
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
