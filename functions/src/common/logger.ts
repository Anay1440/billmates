import * as logger from "firebase-functions/logger";

export { logger };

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
