import { writeFile } from "node:fs/promises";
import { buildDiscovery } from "./buildDiscovery.mjs";

const { initialize, list } = await buildDiscovery();

function fieldType(field) {
  if (field.anyOf) return field.anyOf.map(fieldType).join(" or ");
  if (field.type === "array") return fieldType(field.items) + "[]";
  return Array.isArray(field.type) ? field.type.join(" or ") : field.type;
}

function argumentRows({ properties, required = [] }, prefix = "") {
  const rows = [];
  for (const [name, field] of Object.entries(properties)) {
    const path = prefix + name;
    const label = "`" + path + "`";
    const argument = required.includes(name) ? "**" + label + "**" : label;
    const details = [field.description];
    if (field.minimum !== undefined) details.push("Minimum " + field.minimum + ".");
    if (field.enum) details.push("Options include " + field.enum.join(", ") + ".");
    if (field.default !== undefined && !field.description?.includes("Defaults to")) {
      details.push("Default `" + JSON.stringify(field.default) + "`.");
    }
    if (field.maximum !== undefined && field.maximum !== Number.MAX_SAFE_INTEGER)
      details.push("Maximum " + field.maximum + ".");
    if (field.maxItems !== undefined) details.push("Up to " + field.maxItems + " items.");
    if (field.maxLength !== undefined) details.push("Up to " + field.maxLength + " characters.");
    rows.push("| " + argument + " | " + fieldType(field) + " | " + details.filter(Boolean).join(" ") + " |");
    if (field.properties) rows.push(...argumentRows(field, path + "."));
    if (field.items?.properties) rows.push(...argumentRows(field.items, path + "[]."));
  }
  return rows;
}

const lines = [
  "# BillMates MCP tool reference",
  "",
  "Generated from the SDK discovery responses. Run `pnpm --dir functions exec node documentTools.mjs` from the repository root to refresh.",
  "",
  "## Server instructions",
  "",
  initialize.instructions.split("\n").join("\n\n"),
  "",
  "## Tool calls",
  "",
  "Each heading gives the tool name for `tools/call`. Descriptions are verbatim from `tools/list`. Bold fields are required within their parent object. Brackets indicate array items. Some choices depend on other arguments, such as providing either a group ID or name. All calls require OAuth and current access.",
];
for (const tool of list.tools) {
  lines.push("", "### `" + tool.name + "`", "", tool.description, "");
  const { readOnlyHint, destructiveHint, openWorldHint } = tool.annotations;
  const summary = [readOnlyHint ? "Read" : destructiveHint ? "Write or remove existing data" : "Add data"];
  if (openWorldHint) summary.push("Can fetch external files");
  const rows = argumentRows(tool.inputSchema);
  if (!rows.length) summary.push("No arguments");
  lines.push("**" + summary.join(" · ") + "**");
  if (rows.length) lines.push("", "| Argument | Type | Description |", "| --- | --- | --- |", ...rows);
}
await writeFile(new URL("../docs/mcp-tools.md", import.meta.url), lines.join("\n") + "\n");
