import { randomBytes } from "node:crypto";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  approveMcpConsentInputSchema,
  approveMcpConsentResultSchema,
  getOAuthClientInfoInputSchema,
  groupSummarySchema,
  oauthClientInfoResultSchema,
  listMcpConnectionsInputSchema,
  listMcpConnectionsResultSchema,
  revokeMcpConnectionInputSchema,
} from "@billmates/schemas";
import { db } from "../admin";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";
import { AUTH_CODE_TTL_MS, sha256Hex } from "../mcp/oauth";

export const getOAuthClientInfo = onCall(
  { invoker: "public" },
  async (request) => {
    requireVerifiedUser(request);
    const input = parseInput(getOAuthClientInfoInputSchema, request.data);
    const clientSnap = await db
      .collection("oauthClients")
      .doc(input.clientId)
      .get();
    if (!clientSnap.exists) {
      throw new HttpsError("not-found", "Unknown OAuth client.");
    }
    const client = clientSnap.data() as {
      clientId: string;
      clientName: string;
      redirectUris?: string[];
    };
    if (!client.redirectUris?.includes(input.redirectUri)) {
      throw new HttpsError(
        "invalid-argument",
        "Redirect URI is not registered for this client.",
      );
    }
    return oauthClientInfoResultSchema.parse({
      clientId: client.clientId,
      clientName: client.clientName,
      redirectUri: input.redirectUri,
    });
  },
);

export const approveMcpConsent = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(approveMcpConsentInputSchema, request.data);

    const clientSnap = await db
      .collection("oauthClients")
      .doc(input.clientId)
      .get();
    if (!clientSnap.exists) {
      throw new HttpsError("not-found", "Unknown OAuth client.");
    }
    const client = clientSnap.data() as {
      clientId: string;
      clientName: string;
      redirectUris?: string[];
    };
    if (!client.redirectUris?.includes(input.redirectUri)) {
      throw new HttpsError(
        "invalid-argument",
        "Redirect URI is not registered for this client.",
      );
    }

    const userSnap = await db.collection("users").doc(actor.uid).get();
    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError(
        "failed-precondition",
        "Complete onboarding before connecting an assistant.",
      );
    }

    const uniqueGroupIds = Array.from(new Set(input.allowedGroupIds));
    const allowedGroupNames: string[] = [];

    if (input.groupAccessMode === "selected") {
      if (uniqueGroupIds.length === 0) {
        throw new HttpsError(
          "invalid-argument",
          "Select at least one group or grant access to all groups.",
        );
      }
      const groupSnaps = await Promise.all(
        uniqueGroupIds.map((groupId) =>
          db.collection("groups").doc(groupId).get(),
        ),
      );
      for (const snap of groupSnaps) {
        if (!snap.exists) {
          throw new HttpsError(
            "not-found",
            "One or more selected groups could not be found.",
          );
        }
        const group = groupSummarySchema.parse({
          ...snap.data(),
          groupId: snap.id,
        });
        if (!group.memberUids.includes(actor.uid)) {
          throw new HttpsError(
            "permission-denied",
            "You can only authorize groups you belong to.",
          );
        }
        allowedGroupNames.push(group.name);
      }
    }

    const scopes =
      input.accessMode === "read"
        ? (["mcp:read"] as const)
        : (["mcp:read", "mcp:write"] as const);

    const code = randomBytes(32).toString("base64url");
    const nowMs = Date.now();
    await db
      .collection("oauthCodes")
      .doc(sha256Hex(code))
      .set({
        uid: actor.uid,
        clientId: client.clientId,
        clientName: client.clientName,
        redirectUri: input.redirectUri,
        codeChallenge: input.codeChallenge,
        scopes: [...scopes],
        groupAccessMode: input.groupAccessMode,
        allowedGroupIds:
          input.groupAccessMode === "selected" ? uniqueGroupIds : [],
        allowedGroupNames:
          input.groupAccessMode === "selected" ? allowedGroupNames : [],
        consumed: false,
        expiresAtMs: nowMs + AUTH_CODE_TTL_MS,
        createdAt: new Date(nowMs).toISOString(),
      });

    const redirectUrl = new URL(input.redirectUri);
    redirectUrl.searchParams.set("code", code);
    if (input.state) {
      redirectUrl.searchParams.set("state", input.state);
    }

    return approveMcpConsentResultSchema.parse({
      redirectTo: redirectUrl.toString(),
    });
  },
);

export const revokeMcpConnection = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(revokeMcpConnectionInputSchema, request.data);
    const nowIso = new Date().toISOString();

    const ref = db.collection("mcpConnections").doc(input.grantId);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.uid !== actor.uid) {
      throw new HttpsError("not-found", "Connected app not found.");
    }
    if (snap.data()?.status !== "revoked") {
      await ref.update({
        status: "revoked",
        revokedAt: nowIso,
      });
    }
    return { grantId: input.grantId, status: "revoked" as const };
  },
);

export const listMcpConnections = onCall({ invoker: "public" }, async (request) => {
  const { uid } = requireVerifiedUser(request);
  const { afterGrantId } = parseInput(listMcpConnectionsInputSchema, request.data);
  const account = await db.collection("users").doc(uid).get();
  if (!account.exists) throw new HttpsError("permission-denied", "Account unavailable.");
  assertAccountNotClosing(account.data()!);

  const grants = db.collection("mcpConnections");
  let page = grants.where("uid", "==", uid).orderBy("createdAt", "desc");
  if (afterGrantId) {
    const cursor = await grants.doc(afterGrantId).get();
    if (!cursor.exists || cursor.get("uid") !== uid) {
      throw new HttpsError("invalid-argument", "Invalid connection cursor.");
    }
    page = page.startAfter(cursor);
  }
  const snapshot = await page.limit(26).get();
  const rows = snapshot.docs.slice(0, 25);
  return listMcpConnectionsResultSchema.parse({
    connections: rows.map((row) => row.data()),
    nextGrantId: snapshot.size > 25 ? rows.at(-1)!.id : null,
  });
});
