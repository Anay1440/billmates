import { onRequest } from "firebase-functions/v2/https";
import { resolvePublicOrigin, setCorsHeaders } from "../common/oauthHelpers";
import { logger } from "../common/logger";
import { timeRequest } from "./timing";

export const mcp = onRequest({ invoker: "public" }, async (req, res) => {
  const timing = timeRequest(req, res);
  // Hosting sends token exchange and the following MCP request to one service.
  if (req.path.startsWith("/oauth/") || req.path.startsWith("/.well-known/")) {
    const { handleOAuth } = await import("./oauth");
    return handleOAuth(req, res);
  }

  setCorsHeaders(res);
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.set("Allow", "POST, OPTIONS").status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use POST for stateless MCP requests.",
      },
      id: null,
    });
    return;
  }

  const origin = resolvePublicOrigin(req);
  const rpcMethod =
    typeof req.body === "object" && req.body !== null && "method" in req.body
      ? String((req.body as { method?: unknown }).method ?? "")
      : null;
  logger.info("mcp.request", {
    method: req.method,
    origin,
    path: req.originalUrl || req.url || "/mcp",
    rpcMethod,
  });
  // Only validated, caller-independent discovery can skip live authorization.
  // All batches, tool calls and SDK fallbacks require a bearer token.
  if (
    rpcMethod === "initialize" ||
    rpcMethod === "notifications/initialized" ||
    rpcMethod === "tools/list"
  ) {
    const start = performance.now();
    const { serveDiscovery } = await import("./discovery");
    timing.loadMs = Math.round(performance.now() - start);
    if (serveDiscovery(req, res)) {
      timing.prebuilt = true;
      return;
    }
  }

  const authStart = performance.now();
  const { verifyMcpBearerToken } = await import("./oauthVerify");
  const authResult = await verifyMcpBearerToken(req, origin, timing.auth);
  timing.authMs = Math.round(performance.now() - authStart);
  if (!authResult.ok) {
    logger.warn("mcp.auth_failed", {
      status: authResult.status,
      reason: authResult.message,
      method: req.method,
      rpcMethod,
    });
    res
      .set("WWW-Authenticate", authResult.wwwAuthenticate)
      .set("Cache-Control", "no-store")
      .status(authResult.status)
      .json({
        error: "unauthorized",
        error_description: authResult.message,
      });
    return;
  }

  const loadStart = performance.now();
  const { handleMcpPost } = await import("./transport");
  timing.loadMs = Math.round(performance.now() - loadStart);
  await handleMcpPost(req, res, authResult.grant, origin, rpcMethod);
});
