import { db } from "../admin";

const BATCH_LIMIT = 400;

export async function deleteMcpGrantAndTokens(grantId: string): Promise<void> {
  const [accessSnap, refreshSnap] = await Promise.all([
    db.collection("oauthAccessTokens").where("grantId", "==", grantId).get(),
    db.collection("oauthRefreshTokens").where("grantId", "==", grantId).get(),
  ]);

  const refs = [
    ...accessSnap.docs.map((doc) => doc.ref),
    ...refreshSnap.docs.map((doc) => doc.ref),
    db.collection("mcpConnections").doc(grantId),
  ];

  for (let i = 0; i < refs.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const ref of refs.slice(i, i + BATCH_LIMIT)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}
