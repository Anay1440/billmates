import { onRequest } from "firebase-functions/v2/https";
import { resolvePublicOrigin } from "../common/oauthHelpers";
import { logger } from "../common/logger";
import { verifyMcpBearerToken } from "./oauthVerify";

export const mcp = onRequest({ invoker: "public" }, async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version",
  );
  res.set("Access-Control-Expose-Headers", "WWW-Authenticate, Retry-After");

  if (req.method === "OPTIONS") {
    res.status(204).end();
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
  const authResult = await verifyMcpBearerToken(req, origin);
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

  if (req.method !== "POST") {
    logger.warn("mcp.method_not_allowed", {
      method: req.method,
      uid: authResult.grant.uid,
      grantId: authResult.grant.grantId,
    });
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use POST for stateless MCP requests.",
      },
      id: null,
    });
    return;
  }

  const { handleMcpPost } = await import("./transport");
  await handleMcpPost(req, res, authResult.grant, origin, rpcMethod);
});
