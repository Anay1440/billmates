import { db } from "../admin";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const BATCH_SIZE = 200;
const MAX_BATCHES = 5;

export interface EphemeralCleanupSummary {
  oauthCodes: number;
  oauthAccessTokens: number;
  oauthRefreshTokens: number;
  mcpApprovals: number;
  notifications: number;
  pictureOperations: number;
  compactedOperations: number;
}

async function deleteByQuery(
  buildQuery: (limit: number) => FirebaseFirestore.Query,
): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < MAX_BATCHES; i += 1) {
    const snap = await buildQuery(BATCH_SIZE).get();
    if (snap.empty) break;

    const batch = db.batch();
    for (const doc of snap.docs) batch.delete(doc.ref);
    await batch.commit();
    deleted += snap.size;
    if (snap.size < BATCH_SIZE) break;
  }
  return deleted;
}

// The document ID binds actor and retry key. Keep that reservation, but
// remove every result snapshot, digest and timestamp. A missing digest fails
// the command replay check. Account deletion still finds the marker by actor.
async function compactOperations(nowMs: number) {
  const cutoff = new Date(nowMs - 91 * DAY_MS).toISOString();
  let count = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const size = await db.runTransaction(async (tx) => {
      const page = await tx.get(db.collection("operations").where("createdAt", "<", cutoff)
        .select("actorUid").limit(BATCH_SIZE));
      for (const doc of page.docs) {
        tx.set(doc.ref, { actorUid: doc.get("actorUid") ?? null, status: "expired" });
      }
      return page.size;
    });
    count += size;
    if (size < BATCH_SIZE) break;
  }
  return count;
}

export async function cleanupEphemeralDocs(
  nowMs: number = Date.now(),
): Promise<EphemeralCleanupSummary> {
  const oauthCodeCutoff = nowMs - HOUR_MS;
  const accessTokenCutoff = nowMs - DAY_MS;
  const refreshRevokedCutoffIso = new Date(nowMs - 30 * DAY_MS).toISOString();
  const approvalCutoffIso = new Date(nowMs - 7 * DAY_MS).toISOString();
  const notifCutoffIso = new Date(nowMs - 90 * DAY_MS).toISOString();
  const pictureOpCutoffIso = new Date(nowMs - 30 * DAY_MS).toISOString();

  const [
    rotatedTokens,
    oauthCodes,
    oauthAccessTokens,
    oauthRefreshTokens,
    mcpApprovals,
    notifications,
    pictureOperations,
    compactedOperations,
  ] = await Promise.all([
    // Older token rotations used rotatedAt without revokedAt.
    deleteByQuery((limit) => db.collection("oauthRefreshTokens")
      .where("revoked", "==", true).where("rotatedAt", "<", refreshRevokedCutoffIso).limit(limit)),
    deleteByQuery((limit) =>
      db.collection("oauthCodes").where("expiresAtMs", "<=", oauthCodeCutoff).limit(limit),
    ),
    deleteByQuery((limit) =>
      db.collection("oauthAccessTokens").where("expiresAtMs", "<=", accessTokenCutoff).limit(limit),
    ),
    deleteByQuery((limit) =>
      db
        .collection("oauthRefreshTokens")
        .where("revoked", "==", true)
        .where("revokedAt", "<", refreshRevokedCutoffIso)
        .limit(limit),
    ),
    deleteByQuery((limit) =>
      db.collection("mcpApprovals").where("expiresAt", "<", approvalCutoffIso).limit(limit),
    ),
    deleteByQuery((limit) =>
      db.collection("notifications").where("createdAt", "<", notifCutoffIso).limit(limit),
    ),
    deleteByQuery((limit) =>
      db
        .collectionGroup("pictureOperations")
        .where("updatedAt", "<", pictureOpCutoffIso)
        .limit(limit),
    ),
    compactOperations(nowMs),
  ]);

  return {
    oauthCodes,
    oauthAccessTokens,
    oauthRefreshTokens: oauthRefreshTokens + rotatedTokens,
    mcpApprovals,
    notifications,
    pictureOperations,
    compactedOperations,
  };
}
