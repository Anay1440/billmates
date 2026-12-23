import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { verifyMcpAccessTokenValue } from "../../functions/src/mcp/oauthVerify";

it("checks grant ownership and current account status on every MCP request", async () => {
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
  process.env.GCLOUD_PROJECT = "demo-billmates";
  const { db } = await import("../../functions/src/admin");
  const token = "synthetic-mcp-startup";
  const uid = "startup-user";
  const grantId = "startup-grant";
  const user = db.collection("users").doc(uid);
  const grant = db.collection("mcpConnections").doc(grantId);
  const access = db
    .collection("oauthAccessTokens")
    .doc(createHash("sha256").update(token).digest("hex"));
  const batch = db.batch();
  batch.set(user, { accountStatus: "active" });
  batch.set(grant, { uid, status: "active", clientId: "startup" });
  batch.set(access, { uid, grantId, expiresAtMs: Date.now() + 60000 });
  await batch.commit();

  const post = (body: unknown) => fetch("http://127.0.0.1:5000/mcp", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
  const list = { jsonrpc: "2.0", method: "tools/list", id: "catalog" };
  try {
    const first = {};
    expect(await verifyMcpAccessTokenValue(token, first)).toMatchObject({ ok: true });
    expect(first).toMatchObject({
      restAuth: true, credentialsMs: expect.any(Number),
      tokenReadMs: expect.any(Number), grantUserReadMs: expect.any(Number),
      lastUsedWriteMs: expect.any(Number), scopeValidationMs: expect.any(Number),
    });
    const repeat = {};
    expect(await verifyMcpAccessTokenValue(token, repeat)).toMatchObject({ ok: true });
    expect(repeat).not.toHaveProperty("lastUsedWriteMs");
    const discovery = await post(list);
    expect(discovery.status).toBe(200);
    // A batch goes through the full SDK, even with a single message.
    const sdk = await post([list]);
    expect(sdk.status).toBe(200);
    expect(await discovery.json()).toEqual(await sdk.json());
    await user.update({ accountStatus: "closing" });
    expect((await post(list)).status).toBe(401);
    expect(await verifyMcpAccessTokenValue(token)).toMatchObject({ ok: false });
    await user.update({ accountStatus: "active" });
    await grant.update({ uid: "different-owner" });
    expect(await verifyMcpAccessTokenValue(token)).toEqual({
      ok: false,
      message: "Invalid access token.",
    });
  } finally {
    await db.batch().delete(user).delete(grant).delete(access).commit();
  }
}, 30_000);

it("keeps OAuth discovery available on both the combined and legacy functions", async () => {
  const base = "http://127.0.0.1:5001/demo-billmates/asia-south1";
  for (const name of ["mcp", "oauth"]) {
    const response = await fetch(
      `${base}/${name}/.well-known/oauth-authorization-server`,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      token_endpoint: expect.stringMatching(/\/oauth\/token$/),
    });
  }
});

it("routes token revocation and MCP authentication separately on Hosting", async () => {
  const base = "http://127.0.0.1:5000";
  const revoke = await fetch(base + "/oauth/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: "synthetic-unknown-token" }),
  });
  expect(revoke.status).toBe(200);
  const nested = await fetch(base + "/mcp/oauth/revoke", { method: "POST" });
  expect(nested.status).toBe(401);
  expect(nested.headers.get("www-authenticate")).toContain("resource_metadata");
});
