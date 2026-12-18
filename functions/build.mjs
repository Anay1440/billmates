import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  external: Object.keys(manifest.dependencies),
  outfile: "lib/index.cjs",
});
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
