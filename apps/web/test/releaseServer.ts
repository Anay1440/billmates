import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, preview } from "vite";

// Serve two releases at one origin without changing the emulator's dist directory.
export async function releaseServer() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const outDir = await mkdtemp(join(tmpdir(), "billmates-release-"));
  await cp(join(root, "dist"), outDir, { recursive: true });
  const server = await preview({
    root,
    configFile: false,
    build: { outDir },
    preview: { host: "127.0.0.1", port: 0 },
  });
  return {
    baseURL: server.resolvedUrls!.local[0]!,
    async deploy() {
      await build({
        root,
        logLevel: "error",
        define: {
          "import.meta.env.VITE_APP_VERSION": JSON.stringify(
            "v1.0.1 (Build 987654)",
          ),
        },
        build: { outDir, emptyOutDir: false },
      });
    },
    async close() {
      await server.close();
      await rm(outDir, { recursive: true, force: true });
    },
  };
}
