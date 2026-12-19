import { mcpScopeSchema, type McpScope } from "@billmates/schemas";
import { onRequest } from "firebase-functions/v2/https";
import { randomBytes } from "node:crypto";
import { db } from "../admin";
import { logger } from "../common/logger";
import { ACCESS_TOKEN_TTL_MS, oauthError, readStringParam, sha256Base64Url, sha256Hex } from "../common/oauthHelpers";

export async function exchangeOAuthToken({
  res,
  req,
}: {
  res: Parameters<ReturnType<typeof onRequest>>[1];
  req: Parameters<ReturnType<typeof onRequest>>[0];
}) {
  res.set("Cache-Control", "no-store");
  const body = typeof req.body === "object" && req.body !== null ? (req.body as Record<string, unknown>) : {};
  const grantType = readStringParam(body, "grant_type");
  logger.info("oauth.token_exchange", { grantType: grantType ?? null });

  if (grantType === "authorization_code") {
    const code = readStringParam(body, "code");
    const redirectUri = readStringParam(body, "redirect_uri");
    const clientId = readStringParam(body, "client_id");
    const codeVerifier = readStringParam(body, "code_verifier");

    if (!code || !redirectUri || !clientId || !codeVerifier) {
      oauthError(
        res,
        400,
        "invalid_request",
        "code, redirect_uri, client_id and code_verifier are required.",
      );
      return;
    }

    const codeHash = sha256Hex(code);
    const codeRef = db.collection("oauthCodes").doc(codeHash);

    try {
      const tokenPayload = await db.runTransaction(async (tx) => {
        const codeSnap = await tx.get(codeRef);
        if (!codeSnap.exists) {
          throw new Error("invalid_grant:Invalid authorization code.");
        }
        const data = codeSnap.data() as Record<string, unknown>;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        if (data.consumed === true) {
          throw new Error("invalid_grant:Authorization code already used.");
        }
        if (typeof data.expiresAtMs !== "number" || data.expiresAtMs <= nowMs) {
          throw new Error("invalid_grant:Authorization code expired.");
        }
        if (data.clientId !== clientId || data.redirectUri !== redirectUri) {
          throw new Error("invalid_grant:Client or redirect_uri mismatch.");
        }
        if (sha256Base64Url(codeVerifier) !== data.codeChallenge) {
          throw new Error("invalid_grant:PKCE code_verifier mismatch.");
        }

        if (typeof data.uid !== "string") throw new Error("invalid_grant:Account unavailable.");
        const user = await tx.get(db.collection("users").doc(data.uid));
        if (
          !user.exists ||
          user.get("onboardingCompleted") !== true ||
          user.get("accountStatus") === "closing"
        )
          throw new Error("invalid_grant:Account unavailable.");
        const scopes = Array.isArray(data.scopes)
          ? data.scopes.map((s) => mcpScopeSchema.parse(s))
          : (["mcp:read"] as McpScope[]);

        const grantId = `grant_${randomBytes(12).toString("hex")}`;
        const accessToken = `bm_at_${randomBytes(24).toString("base64url")}`;
        const refreshToken = `bm_rt_${randomBytes(24).toString("base64url")}`;

        tx.update(codeRef, { consumed: true, consumedAt: nowIso });
        tx.set(db.collection("mcpConnections").doc(grantId), {
          grantId,
          uid: data.uid,
          clientId,
          clientName: data.clientName ?? "MCP Assistant",
          scopes,
          groupAccessMode: data.groupAccessMode ?? "all",
          allowedGroupIds: Array.isArray(data.allowedGroupIds) ? data.allowedGroupIds : [],
          allowedGroupNames: Array.isArray(data.allowedGroupNames) ? data.allowedGroupNames : [],
          status: "active",
          createdAt: nowIso,
          lastUsedAt: null,
          revokedAt: null,
        });
        tx.set(db.collection("oauthAccessTokens").doc(sha256Hex(accessToken)), {
          grantId,
          uid: data.uid,
          expiresAtMs: nowMs + ACCESS_TOKEN_TTL_MS,
          createdAt: nowIso,
        });
        tx.set(db.collection("oauthRefreshTokens").doc(sha256Hex(refreshToken)), {
          grantId,
          uid: data.uid,
          revoked: false,
          createdAt: nowIso,
        });

        return {
          access_token: accessToken,
          token_type: "Bearer",
          expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
          refresh_token: refreshToken,
          scope: scopes.join(" "),
        };
      });

      res.status(200).json(tokenPayload);
      logger.info("oauth.token_issued", { grantType: "authorization_code", clientId, scope: tokenPayload.scope });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid authorization grant.";
      logger.warn("oauth.token_rejected", { grantType: "authorization_code", clientId, message });
      oauthError(res, 400, "invalid_grant", message.replace(/^invalid_grant:/, ""));
    }
    return;
  }

  if (grantType === "refresh_token") {
    const refreshToken = readStringParam(body, "refresh_token");
    const clientId = readStringParam(body, "client_id");
    if (!refreshToken) {
      oauthError(res, 400, "invalid_request", "refresh_token is required.");
      return;
    }

    const refreshRef = db.collection("oauthRefreshTokens").doc(sha256Hex(refreshToken));

    try {
      const rotated = await db.runTransaction(async (tx) => {
        const refreshSnap = await tx.get(refreshRef);
        if (!refreshSnap.exists) {
          throw new Error("invalid_grant:Invalid refresh token.");
        }
        const refreshData = refreshSnap.data() as Record<string, unknown>;
        if (refreshData.revoked === true) {
          throw new Error("invalid_grant:Refresh token is no longer active.");
        }
        const grantId = String(refreshData.grantId ?? "");
        const grantRef = db.collection("mcpConnections").doc(grantId);
        const grantSnap = await tx.get(grantRef);
        if (!grantSnap.exists) {
          throw new Error("invalid_grant:Connection not found.");
        }
        const grantData = grantSnap.data() as Record<string, unknown>;
        if (grantData.status !== "active") {
          throw new Error("invalid_grant:Connection has been revoked.");
        }
        const grantUid = String(grantData.uid ?? "");
        const userSnap = await tx.get(db.collection("users").doc(grantUid));
        if (!userSnap.exists || userSnap.data()?.accountStatus === "closing") {
          throw new Error("invalid_grant:Account is no longer active.");
        }
        if (clientId && grantData.clientId !== clientId) {
          throw new Error("invalid_grant:Client mismatch.");
        }

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const nextAccessToken = `bm_at_${randomBytes(24).toString("base64url")}`;
        const nextRefreshToken = `bm_rt_${randomBytes(24).toString("base64url")}`;
        const scopes = Array.isArray(grantData.scopes)
          ? grantData.scopes.map((s) => mcpScopeSchema.parse(s))
          : (["mcp:read"] as McpScope[]);

        tx.update(refreshRef, { revoked: true, rotatedAt: nowIso });
        tx.set(db.collection("oauthAccessTokens").doc(sha256Hex(nextAccessToken)), {
          grantId,
          uid: grantData.uid,
          expiresAtMs: nowMs + ACCESS_TOKEN_TTL_MS,
          createdAt: nowIso,
        });
        tx.set(db.collection("oauthRefreshTokens").doc(sha256Hex(nextRefreshToken)), {
          grantId,
          uid: grantData.uid,
          revoked: false,
          createdAt: nowIso,
        });

        return {
          access_token: nextAccessToken,
          token_type: "Bearer",
          expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
          refresh_token: nextRefreshToken,
          scope: scopes.join(" "),
        };
      });

      res.status(200).json(rotated);
      logger.info("oauth.token_issued", { grantType: "refresh_token", clientId: clientId ?? null, scope: rotated.scope });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Refresh token rejected.";
      logger.warn("oauth.token_rejected", { grantType: "refresh_token", clientId: clientId ?? null, message });
      oauthError(res, 400, "invalid_grant", message.replace(/^invalid_grant:/, ""));
    }
    return;
  }

  oauthError(
    res,
    400,
    "unsupported_grant_type",
    "Supported grant types are authorization_code and refresh_token.",
  );
  return;
}
