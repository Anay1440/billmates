import { logger } from "../common/logger";
import type { ExpressRequest, ExpressResponse } from "../common/oauthHelpers";

export interface AuthTiming {
  credentialsMs?: number;
  tokenReadMs?: number;
  grantUserReadMs?: number;
  lastUsedWriteMs?: number;
  scopeValidationMs?: number;
  restAuth?: boolean;
}

let firstRequest = true;

function operation(req: ExpressRequest) {
  if (req.method === "OPTIONS") return "preflight";
  if (req.path.startsWith("/.well-known/")) return "metadata";
  if (req.path.startsWith("/oauth/")) {
    switch (req.path.replace(/\/+$/, "")) {
      case "/oauth/token": return "token";
      case "/oauth/authorize": return "authorize";
      case "/oauth/register": return "register";
      case "/oauth/revoke": return "revoke";
      default: return "other";
    }
  }
  if (req.method === "GET") return "get";
  switch (req.body?.method) {
    case "initialize": return "initialize";
    case "notifications/initialized": return "initialized";
    case "tools/list": return "list";
    case "tools/call": return "call";
    default: return "other";
  }
}

// Only fixed event names and numeric measurements. The first invocation may
// be an OAuth request. Cloud Run's request log also includes provisioning.
export function timeRequest(req: ExpressRequest, res: ExpressResponse) {
  const start = performance.now();
  const event = "mcp.timing." + operation(req);
  const metrics = {
    firstRequest,
    processAgeMs: Math.round(process.uptime() * 1000),
    authMs: 0,
    auth: {} as AuthTiming,
    loadMs: 0,
    prebuilt: false,
  };
  firstRequest = false;
  function record() {
    res.off("finish", record);
    res.off("close", record);
    logger.info(event, {
      ...metrics,
      ...metrics.auth,
      status: res.statusCode,
      aborted: !res.writableFinished,
      durationMs: Math.round(performance.now() - start),
    });
  }
  res.once("finish", record);
  res.once("close", record);
  return metrics;
}
