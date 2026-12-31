import { readFileSync } from "node:fs";
import { ListToolsResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { expect, it } from "vitest";
import type { ExpressRequest, ExpressResponse } from "../../functions/src/common/oauthHelpers";
import { handleMcpPost } from "../../functions/src/mcp/transport";
import { serverInstructions } from "../../functions/src/mcp/instructions";
import { expenseToolInput } from "../../functions/src/mcp/tools/expenseInput";
import { resolveExpenseSplit } from "../../functions/src/mcp/tools/resolveExpenseSplit";

const grant = {
  uid: "fixture",
  grantId: "fixture",
  clientId: "fixture",
  clientName: "test",
  groupAccessMode: "all",
  allowedGroupIds: [],
  scopes: ["mcp:read"],
} as const;

async function catalog() {
  const req = {
    method: "POST",
    url: "/mcp",
    headers: { "content-type": "application/json" },
    body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  } as ExpressRequest;
  let result: unknown;
  const res = {
    status(code: number) {
      expect(code).toBe(200);
    },
    setHeader() {},
    send(data: Buffer) {
      result = JSON.parse(data.toString()).result;
    },
  } as unknown as ExpressResponse;
  await handleMcpPost(req, res, grant, "https://fixture.invalid", "tools/list");
  return ListToolsResultSchema.parse(result).tools;
}

function checkFields(properties: Record<string, unknown>, section: string, prefix = "") {
  for (const [key, field] of Object.entries(properties)) {
    const {
      description,
      properties: nested,
      items,
    } = field as {
      description?: string;
      properties?: Record<string, unknown>;
      items?: { properties?: Record<string, unknown> };
    };
    const path = prefix + key;
    expect(description, path).toBeTruthy();
    expect(section).toContain("`" + path + "`");
    expect(section).toContain(description);
    if (nested) checkFields(nested, section, path + ".");
    if (items?.properties) checkFields(items.properties, section, path + "[].");
  }
}

it("documents the actual SDK catalog, including nested input fields and write effects", async () => {
  const tools = await catalog();
  const reference = readFileSync("docs/mcp-tools.md", "utf8").replaceAll("\r\n", "\n");
  expect(reference).toContain(serverInstructions.replaceAll("\n", "\n\n"));
  expect(reference.match(/^### /gm)).toHaveLength(tools.length);
  for (const tool of tools) {
    expect(tool.title, tool.name).toBeTruthy();
    expect(tool.description, tool.name).toBeTruthy();
    const section = reference.split("### `" + tool.name + "`\n\n")[1]?.split("\n### ")[0];
    expect(section, tool.name).toContain(tool.description);
    checkFields(tool.inputSchema.properties ?? {}, section ?? "");
    const read = tool.name.startsWith("list_") || tool.name.startsWith("get_");
    expect(tool.annotations?.readOnlyHint, tool.name).toBe(read);
    expect(tool.annotations?.openWorldHint, tool.name).toBe(
      ["create_expense", "upload_receipt", "add_attachment"].includes(tool.name),
    );
    if (!read) expect(tool.annotations?.destructiveHint).toBeTypeOf("boolean");
    if (tool.inputSchema.properties?.retryKey || tool.inputSchema.properties?.uploadId) {
      expect(tool.annotations?.idempotentHint, tool.name).not.toBe(true);
    }
  }
  expect(
    tools
      .filter((t) => t.inputSchema.properties?.approvalId)
      .map((t) => t.name)
      .sort(),
  ).toEqual(["archive_group", "delete_attachment", "delete_expense", "leave_group", "remove_member", "undo"]);
});

it("can resolve each advertised split for both expenses and schedules", async () => {
  const tools = await catalog();
  const peoplePool = [
    { personId: "fixture", uid: "fixture", displayName: "Maya", username: "maya" },
    { personId: "guest", uid: null, displayName: "Dev", username: null },
  ];
  const cases = {
    equal: [{ participantNames: ["me", "Dev"] }, { participantIds: ["fixture", "guest"] }],
    exact: [
      { exactShares: [{ name: "Dev", amount: "12.50" }] },
      { exactShares: [{ personId: "guest", shareMinor: 1250 }] },
    ],
    percentage: [
      { percentageShares: [{ name: "me", percent: 100 }] },
      { percentageShares: [{ personId: "fixture", percent: 100 }] },
    ],
    shares: [
      { weightedShares: [{ name: "Dev", weight: 2 }] },
      { weightedShares: [{ personId: "guest", weight: 2 }] },
    ],
    itemized: [
      { itemized: { items: [{ participantNames: ["Dev"], amount: "12.50" }] } },
      { itemized: { items: [{ participantIds: ["guest"], amountMinor: 1250 }] } },
    ],
  } as const;
  for (const name of ["create_expense", "create_schedule"]) {
    const fields = tools.find((t) => t.name === name)?.inputSchema.properties;
    expect(fields?.splitMethod).toMatchObject({ enum: Object.keys(cases) });
    for (const [splitMethod, [input, expected]] of Object.entries(cases)) {
      expect(fields).toHaveProperty(Object.keys(input)[0]!);
      const args = expenseToolInput.parse({ description: "Lunch", amount: "12.50", splitMethod, ...input });
      const resolved = resolveExpenseSplit({ grant, peoplePool, args, effectiveCurrency: "INR" });
      expect(resolved).toMatchObject({ ok: true, amountMinor: 1250, ...expected });
    }
  }
});
