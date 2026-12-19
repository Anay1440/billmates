import {
  deleteAccountInputSchema,
  deleteAccountResultSchema,
  type DeleteAccountResult,
} from "@billmates/schemas";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { db } from "../admin";
import { cleanupDeletedAccount } from "./accountCleanup";
import { buildDeletedParticipantId, RECENT_SIGN_IN_MAX_AGE_SECONDS } from "../common/accountDeletionHelpers";
import { parseInput, requireVerifiedUser } from "../common/auth";

export async function executeDeleteAccount(args: {
  actorUid: string;
  authTimeSeconds: number | null;
  rawInput: unknown;
}): Promise<DeleteAccountResult> {
  parseInput(deleteAccountInputSchema, args.rawInput);

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (args.authTimeSeconds === null || nowSeconds - args.authTimeSeconds > RECENT_SIGN_IN_MAX_AGE_SECONDS) {
    throw new HttpsError("failed-precondition", "For security, sign in again before deleting your account.");
  }

  const nowIso = new Date().toISOString();
  const anonId = buildDeletedParticipantId(args.actorUid);

  // Step 1: Atomically mark closing, block access and revoke all OAuth grants & tokens.
  await db.runTransaction(async (tx) => {
    const userRef = db.collection("users").doc(args.actorUid);
    const [userSnap, connSnap, rtSnap, atSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(db.collection("mcpConnections").where("uid", "==", args.actorUid)),
      tx.get(db.collection("oauthRefreshTokens").where("uid", "==", args.actorUid)),
      tx.get(db.collection("oauthAccessTokens").where("uid", "==", args.actorUid)),
    ]);

    if (userSnap.exists) {
      tx.update(userRef, {
        accountStatus: "closing",
        anonymizedParticipantId: anonId,
        updatedAt: nowIso,
      });
    }
    for (const cDoc of connSnap.docs) {
      tx.update(cDoc.ref, { status: "revoked", revokedAt: nowIso });
    }
    for (const rtDoc of rtSnap.docs) {
      tx.update(rtDoc.ref, { revoked: true, revokedAt: nowIso });
    }
    for (const atDoc of atSnap.docs) {
      tx.delete(atDoc.ref);
    }
  });

  // Step 2: Run retryable cleanup of private data & anonymization of shared ledger history.
  const summary = await cleanupDeletedAccount(args.actorUid, anonId);
  return deleteAccountResultSchema.parse({
    deleted: true,
    ...summary,
  });
}

export const deleteAccount = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeDeleteAccount({
    actorUid: actor.uid,
    authTimeSeconds: actor.authTimeSeconds,
    rawInput: request.data,
  });
});
