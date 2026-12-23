import { createHash } from "node:crypto";
import type { onRequest, Request } from "firebase-functions/v2/https";
import type { McpScope } from "@billmates/schemas";

export type ExpressRequest = Request;
export type ExpressResponse = Parameters<Parameters<typeof onRequest>[0]>[1];

export const ACCESS_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;
export const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
export const LAST_USED_UPDATE_INTERVAL_MS = 5 * 60 * 1000;

export interface VerifiedMcpGrant {
  readonly grantId: string;
  readonly uid: string;
  readonly clientId: string;
  readonly clientName: string;
  readonly scopes: readonly McpScope[];
  readonly groupAccessMode: "all" | "selected";
  readonly allowedGroupIds: readonly string[];
}

export function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function resolvePublicOrigin(req: ExpressRequest): string {
  const forwardedHost =
    (typeof req.headers["x-forwarded-host"] === "string"
      ? req.headers["x-forwarded-host"]
      : undefined) ||
    (typeof req.headers["x-fh-requested-host"] === "string"
      ? req.headers["x-fh-requested-host"]
      : undefined);
  const host =
    forwardedHost?.split(",")[0]?.trim() ||
    req.headers.host ||
    "127.0.0.1:5000";

  const forwardedProto =
    typeof req.headers["x-forwarded-proto"] === "string"
      ? req.headers["x-forwarded-proto"].split(",")[0]?.trim()
      : undefined;
  const proto =
    forwardedProto ||
    (host.startsWith("127.0.0.1") || host.startsWith("localhost")
      ? "http"
      : "https");
  return `${proto}://${host}`;
}

export function isAllowedRedirectUri(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function setCorsHeaders(res: ExpressResponse) {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version",
  );
  res.set("Access-Control-Expose-Headers", "WWW-Authenticate, Retry-After");
}

export function oauthError(
  res: ExpressResponse,
  status: number,
  error: string,
  description: string,
) {
  res.set("Cache-Control", "no-store");
  res.status(status).json({ error, error_description: description });
}

export function readStringParam(
  source: Record<string, unknown>,
  key: string,
): string | undefined {
  const val = source[key];
  return typeof val === "string" && val.length > 0 ? val : undefined;
}
