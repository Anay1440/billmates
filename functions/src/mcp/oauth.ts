import { onRequest } from "firebase-functions/v2/https";
import { randomBytes } from "node:crypto";
import { db } from "../admin";
import { logger } from "../common/logger";
import { exchangeOAuthToken } from "./exchangeOAuthToken";
import {
  isAllowedRedirectUri,
  oauthError,
  readStringParam,
  resolvePublicOrigin,
  setCorsHeaders,
  sha256Hex,
} from "../common/oauthHelpers";
export {
  AUTH_CODE_TTL_MS,
  isAllowedRedirectUri,
  resolvePublicOrigin,
  sha256Base64Url,
  sha256Hex,
  type VerifiedMcpGrant,
} from "../common/oauthHelpers";
export { verifyMcpAccessTokenValue, verifyMcpBearerToken } from "./oauthVerify";

export const oauth = onRequest({ invoker: "public" }, async (req, res) => {
  setCorsHeaders(res);
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  const origin = resolvePublicOrigin(req);
  const path = req.path.replace(/\/+$/, "") || "/";
  logger.info("oauth.request", { method: req.method, path, origin });

  // 1. OAuth Protected Resource Metadata (RFC 9728)
  if (
    req.method === "GET" &&
    (path === "/.well-known/oauth-protected-resource" || path === "/.well-known/oauth-protected-resource/mcp")
  ) {
    res.set("Cache-Control", "no-store").json({
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      scopes_supported: ["mcp:read", "mcp:write"],
      bearer_methods_supported: ["header"],
    });
    return;
  }

  // 2. OAuth Authorization Server Metadata (RFC 8414)
  if (req.method === "GET" && path === "/.well-known/oauth-authorization-server") {
    res.set("Cache-Control", "no-store").json({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      revocation_endpoint: `${origin}/oauth/revoke`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
      scopes_supported: ["mcp:read", "mcp:write"],
    });
    return;
  }

  // 3. Dynamic Client Registration (RFC 7591)
  if (req.method === "POST" && path === "/oauth/register") {
    const body =
      typeof req.body === "object" && req.body !== null ? (req.body as Record<string, unknown>) : {};
    const rawRedirects = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.filter(
          (item): item is string => typeof item === "string" && isAllowedRedirectUri(item),
        )
      : [];
    if (rawRedirects.length === 0) {
      oauthError(
        res,
        400,
        "invalid_redirect_uri",
        "Provide at least one valid https or localhost redirect_uri.",
      );
      return;
    }
    const clientNameRaw =
      typeof body.client_name === "string" && body.client_name.trim()
        ? body.client_name.trim().slice(0, 80)
        : "MCP Assistant";

    const clientId = `bm_cli_${randomBytes(12).toString("hex")}`;
    const nowIso = new Date().toISOString();
    await db.collection("oauthClients").doc(clientId).set({
      clientId,
      clientName: clientNameRaw,
      redirectUris: rawRedirects,
      createdAt: nowIso,
    });
    logger.info("oauth.client_registered", {
      clientId,
      clientName: clientNameRaw,
      redirectCount: rawRedirects.length,
    });

    res
      .set("Cache-Control", "no-store")
      .status(201)
      .json({
        client_id: clientId,
        client_name: clientNameRaw,
        redirect_uris: rawRedirects,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: "mcp:read mcp:write",
      });
    return;
  }

  // 4. Authorization Endpoint -> validates request and redirects to React consent page
  if (req.method === "GET" && path === "/oauth/authorize") {
    const q = req.query as Record<string, unknown>;
    const responseType = readStringParam(q, "response_type");
    const clientId = readStringParam(q, "client_id");
    const redirectUri = readStringParam(q, "redirect_uri");
    const codeChallenge = readStringParam(q, "code_challenge");
    const codeChallengeMethod = readStringParam(q, "code_challenge_method");
    const scope = readStringParam(q, "scope") ?? "mcp:read mcp:write";
    const state = readStringParam(q, "state");
    const resource = readStringParam(q, "resource");

    if (
      responseType !== "code" ||
      !clientId ||
      !redirectUri ||
      !codeChallenge ||
      codeChallengeMethod !== "S256"
    ) {
      oauthError(
        res,
        400,
        "invalid_request",
        "Missing or invalid OAuth authorization parameters (PKCE S256 required).",
      );
      return;
    }

    const clientSnap = await db.collection("oauthClients").doc(clientId).get();
    if (!clientSnap.exists) {
      oauthError(res, 400, "invalid_client", "Unknown OAuth client_id.");
      return;
    }
    const clientData = clientSnap.data() as {
      redirectUris?: string[];
    };
    if (!clientData.redirectUris?.includes(redirectUri)) {
      oauthError(res, 400, "invalid_request", "redirect_uri does not match registered client.");
      return;
    }

    const consentParams = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      scope,
    });
    if (state) consentParams.set("state", state);
    if (resource) consentParams.set("resource", resource);

    res.redirect(302, `${origin}/oauth/consent?${consentParams.toString()}`);
    return;
  }

  // 5. Token Endpoint (authorization_code + refresh_token)
  if (req.method === "POST" && path === "/oauth/token") {
    return await exchangeOAuthToken({ res, req });
  }

  // 6. Token Revocation Endpoint (RFC 7009)
  if (req.method === "POST" && path === "/oauth/revoke") {
    res.set("Cache-Control", "no-store");
    const body =
      typeof req.body === "object" && req.body !== null ? (req.body as Record<string, unknown>) : {};
    const token = readStringParam(body, "token");
    if (token) {
      const hash = sha256Hex(token);
      const [accessSnap, refreshSnap] = await Promise.all([
        db.collection("oauthAccessTokens").doc(hash).get(),
        db.collection("oauthRefreshTokens").doc(hash).get(),
      ]);
      const grantId =
        (accessSnap.data()?.grantId as string | undefined) ??
        (refreshSnap.data()?.grantId as string | undefined);
      if (grantId) {
        await db.collection("mcpConnections").doc(grantId).update({
          status: "revoked",
          revokedAt: new Date().toISOString(),
        });
        logger.info("oauth.token_revoked", { grantId });
      }
    }
    res.status(200).end();
    return;
  }

  res.status(404).json({ error: "not_found" });
});
