import type { McpScope } from "@billmates/schemas";
import { logger } from "../common/logger";
import {
  AUTH_CODE_TTL_MS,
  LAST_USED_UPDATE_INTERVAL_MS,
  sha256Hex,
  type ExpressRequest,
  type VerifiedMcpGrant,
} from "../common/oauthHelpers";

export async function verifyMcpAccessTokenValue(
  token: string,
): Promise<
  | { ok: true; grant: VerifiedMcpGrant }
  | { ok: false; message: string }
> {
  if (!token) {
    return { ok: false, message: "Missing bearer token." };
  }

  const { db } = await import("../admin");
  const tokenSnap = await db
    .collection("oauthAccessTokens")
    .doc(sha256Hex(token))
    .get();
  if (!tokenSnap.exists) {
    logger.warn("oauth.verify_failed", { reason: "token_not_found" });
    return { ok: false, message: "Invalid access token." };
  }

  const tokenData = tokenSnap.data() as Record<string, unknown>;
  const nowMs = Date.now();
  if (
    typeof tokenData.expiresAtMs !== "number" ||
    tokenData.expiresAtMs <= nowMs
  ) {
    logger.warn("oauth.verify_failed", {
      reason: "token_expired",
      grantId: String(tokenData.grantId ?? ""),
    });
    return { ok: false, message: "Access token has expired." };
  }

  const grantId = String(tokenData.grantId ?? "");
  const uid = tokenData.uid;
  if (typeof uid !== "string" || !uid || !grantId) {
    return { ok: false, message: "Invalid access token." };
  }
  const grantRef = db.collection("mcpConnections").doc(grantId);
  const [grantSnap, userSnap] = await db.getAll(
    grantRef,
    db.collection("users").doc(uid),
  );
  if (!grantSnap?.exists) {
    logger.warn("oauth.verify_failed", { reason: "grant_not_found", grantId });
    return { ok: false, message: "Connection grant not found." };
  }

  const grantData = grantSnap.data() as Record<string, unknown>;
  if (grantData.status !== "active") {
    logger.warn("oauth.verify_failed", { reason: "grant_revoked", grantId });
    return { ok: false, message: "Connection has been revoked." };
  }

  if (grantData.uid !== uid) {
    return { ok: false, message: "Invalid access token." };
  }
  if (!userSnap?.exists || userSnap.data()?.accountStatus === "closing") {
    logger.warn("oauth.verify_failed", { reason: "account_inactive", grantId, uid });
    return { ok: false, message: "Account is no longer active." };
  }

  // Coarse last-used update to avoid a Firestore write on every MCP request.
  const lastUsedMs =
    typeof grantData.lastUsedAt === "string"
      ? Date.parse(grantData.lastUsedAt)
      : 0;
  if (!lastUsedMs || nowMs - lastUsedMs >= LAST_USED_UPDATE_INTERVAL_MS) {
    await grantRef.update({ lastUsedAt: new Date(nowMs).toISOString() });
  }

  const { mcpScopeSchema } = await import("@billmates/schemas");
  const scopes = Array.isArray(grantData.scopes)
    ? grantData.scopes.map((s) => mcpScopeSchema.parse(s))
    : (["mcp:read"] as McpScope[]);

  return {
    ok: true,
    grant: {
      grantId,
      uid,
      clientId: String(grantData.clientId),
      clientName: String(grantData.clientName ?? "MCP"),
      scopes,
      groupAccessMode:
        grantData.groupAccessMode === "selected" ? "selected" : "all",
      allowedGroupIds: Array.isArray(grantData.allowedGroupIds)
        ? grantData.allowedGroupIds.filter(
            (id): id is string => typeof id === "string",
          )
        : [],
    },
  };
}

export async function verifyMcpBearerToken(
  req: ExpressRequest,
  origin: string,
): Promise<
  | { ok: true; grant: VerifiedMcpGrant }
  | { ok: false; status: number; wwwAuthenticate: string; message: string }
> {
  const metadataUrl = `${origin}/.well-known/oauth-protected-resource`;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      wwwAuthenticate: `Bearer resource_metadata="${metadataUrl}", scope="mcp:read mcp:write"`,
      message: "Authentication required.",
    };
  }
  const token = authHeader.slice("Bearer ".length).trim();
  const verified = await verifyMcpAccessTokenValue(token);
  if (!verified.ok) {
    return {
      ok: false,
      status: 401,
      wwwAuthenticate: `Bearer resource_metadata="${metadataUrl}", error="invalid_token"`,
      message: verified.message,
    };
  }
  return verified;
}

export { AUTH_CODE_TTL_MS };
