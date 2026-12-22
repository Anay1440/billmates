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

  try {
    expect(await verifyMcpAccessTokenValue(token)).toMatchObject({ ok: true });
    await user.update({ accountStatus: "closing" });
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
});
