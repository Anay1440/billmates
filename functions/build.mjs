import { build } from "esbuild";
import process from "node:process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  define: {
    "process.env.BILLMATES_RUNTIME_ACCOUNT":
      JSON.stringify(process.env.BILLMATES_RUNTIME_ACCOUNT) ?? "undefined",
  },
  external: Object.keys(manifest.dependencies),
  outfile: "lib/index.cjs",
});
// Check what the Firebase CLI will discover, including module evaluation order.
const endpoints = createRequire(import.meta.url)("./lib/index.cjs");
const { hosting } = JSON.parse(readFileSync("../firebase.json", "utf8"));
const route = hosting.rewrites.find((rule) => rule.source === "/api/health");
const health = endpoints.health;
if (
  route?.function?.region !== "asia-south1" ||
  Object.values(endpoints).some(
    (fn) =>
      fn?.__endpoint?.region?.[0] !== "asia-south1" ||
      fn?.__endpoint?.serviceAccountEmail !==
        process.env.BILLMATES_RUNTIME_ACCOUNT,
  ) ||
  !health?.__endpoint
) {
  throw new Error(
    "Check every function region, Hosting rewrite and runtime identity",
  );
}
// Only upload bundled workspace code and the two runtime SDKs.
const dependencies = Object.fromEntries(
  Object.keys(manifest.dependencies).map((name) => [
    name,
    JSON.parse(readFileSync("node_modules/" + name + "/package.json", "utf8"))
      .version,
  ]),
);
writeFileSync(
  "lib/package.json",
  JSON.stringify(
    {
      name: "billmates-functions",
      private: true,
      engines: manifest.engines,
      main: "index.cjs",
      dependencies,
    },
    null,
    2,
  ),
);
