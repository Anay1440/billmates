import type { Firestore } from "firebase-admin/firestore";
import type { AuthTiming } from "./timing";
import type { McpScope } from "@billmates/schemas";
import { logger } from "../common/logger";
import {
  AUTH_CODE_TTL_MS,
  LAST_USED_UPDATE_INTERVAL_MS,
  sha256Hex,
  type ExpressRequest,
  type VerifiedMcpGrant,
} from "../common/oauthHelpers";
import {
  prepareRestAuth,
  restBatchGetDocuments,
  restGetDocument,
  restPatchStringField,
  type RestAuthContext,
} from "./firestoreRest";

interface McpAuthStore {
  getToken(tokenHash: string): Promise<Record<string, unknown> | null>;
  getGrantAndUser(
    grantId: string,
    uid: string,
  ): Promise<[Record<string, unknown> | null, Record<string, unknown> | null]>;
  updateLastUsed(grantId: string, iso: string): Promise<void>;
}

function createRestAuthStore(ctx: RestAuthContext): McpAuthStore {
  return {
    getToken: (tokenHash) => restGetDocument(ctx, "oauthAccessTokens", tokenHash),
    async getGrantAndUser(grantId, uid) {
      const [grant, user] = await restBatchGetDocuments(ctx, [
        { collection: "mcpConnections", docId: grantId },
        { collection: "users", docId: uid },
      ]);
      return [grant ?? null, user ?? null];
    },
    updateLastUsed: (grantId, iso) =>
      restPatchStringField(ctx, "mcpConnections", grantId, "lastUsedAt", iso),
  };
}

function createFirestoreAuthStore(db: Firestore): McpAuthStore {
  return {
    async getToken(tokenHash) {
      const snap = await db.collection("oauthAccessTokens").doc(tokenHash).get();
      return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    },
    async getGrantAndUser(grantId, uid) {
      const [grantSnap, userSnap] = await db.getAll(
        db.collection("mcpConnections").doc(grantId),
        db.collection("users").doc(uid),
      );
      return [
        grantSnap?.exists ? (grantSnap.data() as Record<string, unknown>) : null,
        userSnap?.exists ? (userSnap.data() as Record<string, unknown>) : null,
      ];
    },
    async updateLastUsed(grantId, iso) {
      await db.collection("mcpConnections").doc(grantId).update({ lastUsedAt: iso });
    },
  };
}

async function verifyWithStore(
  token: string,
  store: McpAuthStore,
  timing: AuthTiming,
  scopesPromise: Promise<typeof import("@billmates/schemas")>,
): Promise<
  | { ok: true; grant: VerifiedMcpGrant }
  | { ok: false; message: string }
> {
  const tokenStart = performance.now();
  const tokenData = await store.getToken(sha256Hex(token));
  timing.tokenReadMs = Math.round(performance.now() - tokenStart);
  if (!tokenData) {
    logger.warn("oauth.verify_failed", { reason: "token_not_found" });
    return { ok: false, message: "Invalid access token." };
  }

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

  const grantStart = performance.now();
  const [grantData, userData] = await store.getGrantAndUser(grantId, uid);
  timing.grantUserReadMs = Math.round(performance.now() - grantStart);
  if (!grantData) {
    logger.warn("oauth.verify_failed", { reason: "grant_not_found", grantId });
    return { ok: false, message: "Connection grant not found." };
  }

  if (grantData.status !== "active") {
    logger.warn("oauth.verify_failed", { reason: "grant_revoked", grantId });
    return { ok: false, message: "Connection has been revoked." };
  }

  if (grantData.uid !== uid) {
    return { ok: false, message: "Invalid access token." };
  }
  if (!userData || userData.accountStatus === "closing") {
    logger.warn("oauth.verify_failed", { reason: "account_inactive", grantId, uid });
    return { ok: false, message: "Account is no longer active." };
  }

  // Coarse last-used update to avoid a Firestore write on every MCP request.
  const lastUsedMs =
    typeof grantData.lastUsedAt === "string"
      ? Date.parse(grantData.lastUsedAt)
      : 0;
  if (!lastUsedMs || nowMs - lastUsedMs >= LAST_USED_UPDATE_INTERVAL_MS) {
    const writeStart = performance.now();
    await store.updateLastUsed(grantId, new Date(nowMs).toISOString());
    timing.lastUsedWriteMs = Math.round(performance.now() - writeStart);
  }

  const scopeStart = performance.now();
  const { mcpScopeSchema } = await scopesPromise;
  const scopes = Array.isArray(grantData.scopes)
    ? grantData.scopes.map((s) => mcpScopeSchema.parse(s))
    : (["mcp:read"] as McpScope[]);

  timing.scopeValidationMs = Math.round(performance.now() - scopeStart);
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

export async function verifyMcpAccessTokenValue(
  token: string,
  timing: AuthTiming = {},
  preloaded?: {
    restCtx?: RestAuthContext;
    scopesPromise?: Promise<typeof import("@billmates/schemas")>;
  },
): Promise<
  | { ok: true; grant: VerifiedMcpGrant }
  | { ok: false; message: string }
> {
  if (!token) {
    return { ok: false, message: "Missing bearer token." };
  }

  const scopesPromise = preloaded?.scopesPromise ?? import("@billmates/schemas");
  let restCtx = preloaded?.restCtx;
  if (!restCtx) {
    const credStart = performance.now();
    restCtx = await prepareRestAuth();
    timing.credentialsMs = Math.round(performance.now() - credStart);
  }
  timing.restAuth = true;

  return verifyWithStore(token, createRestAuthStore(restCtx), timing, scopesPromise);
}

export async function verifyMcpAccessTokenWithFirestore(
  token: string,
  db: Firestore,
  timing: AuthTiming = {},
): Promise<
  | { ok: true; grant: VerifiedMcpGrant }
  | { ok: false; message: string }
> {
  if (!token) {
    return { ok: false, message: "Missing bearer token." };
  }
  return verifyWithStore(
    token,
    createFirestoreAuthStore(db),
    timing,
    import("@billmates/schemas"),
  );
}

export async function verifyMcpBearerToken(
  req: ExpressRequest,
  origin: string,
  timing: AuthTiming = {},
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

  // Prepare Google Cloud credentials and scope validation schema concurrently.
  const credStart = performance.now();
  const scopesPromise = import("@billmates/schemas");
  const restCtx = await prepareRestAuth();
  timing.credentialsMs = Math.round(performance.now() - credStart);

  const verified = await verifyMcpAccessTokenValue(token, timing, {
    restCtx,
    scopesPromise,
  });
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
