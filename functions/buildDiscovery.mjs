import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";

// Run the same stateless SDK handler used for tool calls. No credentials,
// database reads or tool invocations are needed to generate discovery results.
export async function buildDiscovery() {
  const outfile = "node_modules/.cache/billmates-discovery.cjs";
  await build({
    entryPoints: ["src/mcp/transport.ts"],
    bundle: true,
    platform: "node",
    target: "node22",
    external: ["firebase-admin", "firebase-functions", "jpeg-js", "@modelcontextprotocol/sdk", "zod"],
    outfile,
  });
  const { handleMcpPost } = createRequire(import.meta.url)("./" + outfile);

  async function discover(name, scopes, groupAccessMode) {
    const origin = "https://" + name + ".invalid";
    const grant = {
      uid: name, grantId: name, clientId: name, clientName: name, scopes,
      groupAccessMode, allowedGroupIds: groupAccessMode === "all" ? [] : [name],
    };
    async function request(method, params) {
      const req = {
        method: "POST",
        url: "/mcp",
        headers: { "content-type": "application/json" },
        body: { jsonrpc: "2.0", id: 1, method, params },
      };
      let result;
      const res = {
        status(code) { assert.equal(code, 200); return this; },
        setHeader() {},
        send(data) { result = JSON.parse(data.toString()).result; },
      };
      await handleMcpPost(req, res, grant, origin, method);
      assert.ok(result, "Missing SDK result for " + method);
      return result;
    }
    const initialize = await request("initialize", {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name, version: "1" },
    });
    const list = await request("tools/list", {});
    assert.ok(list.tools.length && !list.nextCursor, "Expected a single nonempty tool catalog");
    return { initialize, list };
  }

  const catalog = await discover("readonly-fixture", ["mcp:read"], "all");
  const scoped = await discover("scoped-fixture", ["mcp:read", "mcp:write"], "selected");
  assert.deepEqual(catalog, scoped, "Discovery must be independent of the caller and origin");
  return catalog;
}
