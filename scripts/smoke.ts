import assert from "node:assert/strict";

// Use only public routes. A Hosting fallback can return HTTP 200 for a missing rewrite.
export async function smokeTest(origin: string) {
  async function get(path: string, status = 200) {
    const response = await fetch(origin + path, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    assert.equal(response.status, status, "Unexpected status at " + path);
    return response;
  }
  assert.match(await (await get("/")).text(), /<title>BillMates/);
  assert.deepEqual(await (await get("/api/health")).json(), {
    service: "billmates",
    ok: true,
  });
  const manifest = await (await get("/manifest.webmanifest")).json();
  assert.equal(manifest.name, "BillMates");
  assert.equal(manifest.display, "standalone");
  assert.match(
    (await get("/sw.js")).headers.get("content-type") ?? "",
    /javascript/,
  );
  const metadata = "/.well-known/oauth-protected-resource";
  const resource = await (await get(metadata)).json();
  assert.equal(resource.resource, origin + "/mcp");
  assert.deepEqual(resource.authorization_servers, [origin]);
  const server = await (
    await get("/.well-known/oauth-authorization-server")
  ).json();
  assert.equal(server.issuer, origin);
  assert.equal(server.token_endpoint, origin + "/oauth/token");
  await get("/mcp", 405);
  const post = (method: string, params: object) => fetch(origin + "/mcp", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const catalog = await post("tools/list", {});
  assert.equal(catalog.status, 200);
  assert.ok((await catalog.json()).result.tools.some(
    (tool: { name: string }) => tool.name === "list_groups",
  ));
  const denied = await post("tools/call", { name: "list_groups", arguments: {} });
  assert.equal(denied.status, 401);
  const challenge = denied.headers.get("www-authenticate");
  assert.ok(
    challenge?.includes('resource_metadata="' + origin + metadata + '"'),
  );
}
