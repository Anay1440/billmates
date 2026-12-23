import { build } from "esbuild";
import { buildDiscovery } from "./buildDiscovery.mjs";
import { runtimeEntry } from "./runtimeEntry.mjs";
import { execFileSync } from "node:child_process";
import process from "node:process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
// Bundle the protocol SDK and its matching Zod version to avoid loading hundreds of files.
const external = ["firebase-admin", "firebase-functions", "jpeg-js"];
const discoveryJson = JSON.stringify(await buildDiscovery());
await build({
  stdin: {
    contents: runtimeEntry(readFileSync("src/index.ts", "utf8")),
    resolveDir: process.cwd() + "/src",
  },
  bundle: true,
  platform: "node",
  target: "node22",
  define: {
    BILLMATES_DISCOVERY: JSON.stringify(discoveryJson),
    "process.env.BILLMATES_RUNTIME_ACCOUNT":
      JSON.stringify(process.env.BILLMATES_RUNTIME_ACCOUNT) ?? "undefined",
  },
  external,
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
// Compare representative HTTP, callable and scheduled targets with discovery.
const checkTarget = `
  const assert = require("node:assert/strict");
  const handlers = require("./lib/index.cjs");
  const target = process.env.FUNCTION_TARGET;
  assert.deepEqual(Object.keys(handlers), [target]);
  const actual = JSON.stringify(handlers[target].__endpoint);
  assert.deepEqual(JSON.parse(actual), JSON.parse(require("node:fs").readFileSync(0, "utf8")));
`;
for (const target of ["mcp", "oauth", "createExpense", "processRecurringExpenses"]) {
  execFileSync(process.execPath, ["-e", checkTarget], {
    env: { ...process.env, FUNCTION_TARGET: target },
    input: JSON.stringify(endpoints[target].__endpoint),
  });
}

// Only upload bundled workspace code and external dependencies.
const dependencies = Object.fromEntries(
  external.map((name) => [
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
