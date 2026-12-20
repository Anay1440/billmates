import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, delimiter } from "node:path";
import process from "node:process";

const require = createRequire(import.meta.url);
const cli = join(
  dirname(require.resolve("firebase-tools/package.json")),
  "lib/bin/firebase.js",
);
const mode = process.argv[2];
const isExec = mode === "test" || mode === "e2e";
const args = [
  isExec ? "emulators:exec" : "emulators:start",
  "--project",
  "demo-billmates",
  "--only",
  "auth,firestore,storage,functions,hosting",
];
if (mode === "test") {
  args.push("pnpm exec vitest run tests/emulator --no-file-parallelism");
}
if (mode === "e2e") {
  const shard = process.argv[3];
  if (shard !== undefined && !/^[1-9]\d*\/[1-9]\d*$/.test(shard)) {
    throw new Error("Expected a Playwright shard such as 1/3");
  }
  args.push(
    "pnpm exec playwright test -c playwright.emulators.config.ts" +
      (shard ? " --shard=" + shard : ""),
  );
}
const env = { ...process.env };
if (process.platform === "win32") {
  // PATH may still point to an older JDK. Prefer an installed JDK 21+ for this child only.
  const homes = ["Java", "Microsoft", "Eclipse Adoptium"]
    .map((vendor) => join(env.ProgramFiles || "C:/Program Files", vendor))
    .filter(existsSync)
    .flatMap((dir) => readdirSync(dir).map((name) => join(dir, name)));
  const java = [env.JAVA_HOME, ...homes].find(
    (home) =>
      home &&
      Number(home.match(/jdk-?(\d+)/i)?.[1]) >= 21 &&
      existsSync(join(home, "bin/java.exe")),
  );
  if (java) {
    const key =
      Object.keys(env).find((k) => k.toLowerCase() === "path") || "Path";
    env[key] = join(java, "bin") + delimiter + env[key];
  }
}
const result = spawnSync(process.execPath, [cli, ...args], {
  env,
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
