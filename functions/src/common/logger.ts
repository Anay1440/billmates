import * as cloud from "firebase-functions/logger";

// All application log messages are static event names. Never spread arbitrary
// payloads, identifiers, URLs or exception text into Cloud Logging.
const counters = new Set([
  "credentialsMs", "tokenReadMs", "grantUserReadMs", "lastUsedWriteMs", "scopeValidationMs", "restAuth",
  "firstRequest", "processAgeMs", "authMs", "loadMs", "prebuilt", "aborted",
  "count", "requested", "sentCount", "durationMs", "status", "retryAfterSeconds",
  "scannedSchedules", "postedOccurrences", "pausedSchedules", "attempts", "replayed", "changes",
  "more", "reset", "hasFile", "hasDataBase64", "fallbackToPendingLink"]);
const reasons = new Set(["token_not_found", "token_expired", "grant_not_found", "grant_revoked", "account_inactive"]);

export function safeFields(fields: object = {}) {
  return Object.fromEntries(Object.entries(fields).filter(([key, value]) => {
    if (counters.has(key)) return typeof value === "number" || typeof value === "boolean";
    if (key === "reason") return reasons.has(value);
    return key === "tool" && typeof value === "string" && /^[a-z_]{1,64}$/.test(value);
  }));
}

export const logger = {
  info: (event: string, fields?: object) => cloud.info(event, safeFields(fields)),
  warn: (event: string, fields?: object) => cloud.warn(event, safeFields(fields)),
  error: (event: string, fields?: object) => cloud.error(event, safeFields(fields)),
};

export interface UrlLogInfo {
  readonly valid: boolean;
  readonly protocol?: string;
  readonly host?: string;
  readonly hostname?: string;
  readonly port?: string;
  readonly origin?: string;
  readonly pathname?: string;
  readonly hasQuery?: boolean;
  readonly hasAuth?: boolean;
  readonly rawLength: number;
}

/**
 * Describe a URL safely for structured logs (host/origin/path without query tokens or credentials).
 */
export function describeUrlForLog(rawUrl: string): UrlLogInfo {
  try {
    const parsed = new URL(rawUrl);
    return {
      valid: true,
      protocol: parsed.protocol,
      host: parsed.host,
      hostname: parsed.hostname.toLowerCase(),
      port: parsed.port || undefined,
      origin: parsed.origin,
      pathname: parsed.pathname,
      hasQuery: parsed.search.length > 0,
      hasAuth: Boolean(parsed.username || parsed.password),
      rawLength: rawUrl.length,
    };
  } catch {
    return {
      valid: false,
      rawLength: rawUrl.length,
    };
  }
}

/**
 * Extract safe diagnostic fields from an unknown error for structured logs.
 */
export function errorInfo(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    const extras = error as { code?: unknown; reason?: unknown; status?: unknown };
    return {
      name: error.name,
      message: error.message,
      ...(extras.code !== undefined ? { code: extras.code } : {}),
      ...(extras.reason !== undefined ? { reason: extras.reason } : {}),
      ...(extras.status !== undefined ? { status: extras.status } : {}),
    };
  }
  return { message: String(error) };
}
