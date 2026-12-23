import {
  InitializedNotificationSchema,
  InitializeRequestSchema,
  JSONRPCNotificationSchema,
  JSONRPCRequestSchema,
  ListToolsRequestSchema,
  SUPPORTED_PROTOCOL_VERSIONS,
} from "@modelcontextprotocol/sdk/types.js";
import type { ExpressRequest, ExpressResponse } from "../common/oauthHelpers";

export interface Discovery {
  initialize: { protocolVersion: string; [key: string]: unknown };
  list: { tools: unknown[] };
}

// Injected by esbuild. Source-only environments can fall back to the SDK.
declare const BILLMATES_DISCOVERY: string;
const compiled: Discovery | undefined = typeof BILLMATES_DISCOVERY === "undefined"
  ? undefined : JSON.parse(BILLMATES_DISCOVERY);

// Only handle ordinary, validated single messages. Leave errors, batches and
// extensions to the full transport so clients retain its protocol behavior.
export function serveDiscovery(
  req: ExpressRequest,
  res: ExpressResponse,
  catalog = compiled,
): boolean {
  if (!catalog) return false;
  const accept = req.headers.accept;
  if (accept !== undefined &&
      (!accept.includes("application/json") || !accept.includes("text/event-stream"))) return false;
  if (req.headers["content-type"]?.split(";")[0]?.trim() !== "application/json") return false;
  const version = req.headers["mcp-protocol-version"];
  if (version !== undefined &&
      (typeof version !== "string" || !SUPPORTED_PROTOCOL_VERSIONS.includes(version))) return false;

  const body = req.body;
  if (body?.method === "notifications/initialized") {
    if (!JSONRPCNotificationSchema.safeParse(body).success ||
        !InitializedNotificationSchema.safeParse(body).success) return false;
    res.status(202).end();
    return true;
  }
  const request = JSONRPCRequestSchema.safeParse(body);
  if (!request.success) return false;
  const { id, method } = request.data;
  if (method === "initialize") {
    const init = InitializeRequestSchema.safeParse(body);
    if (!init.success) return false;
    const version = init.data.params.protocolVersion;
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(version)
      ? version : catalog.initialize.protocolVersion;
    res.json({ jsonrpc: "2.0", id, result: { ...catalog.initialize, protocolVersion } });
    return true;
  }
  if (method !== "tools/list" || !ListToolsRequestSchema.safeParse(body).success) return false;
  res.json({ jsonrpc: "2.0", id, result: catalog.list });
  return true;
}
