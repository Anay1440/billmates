import {
  assertFails,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDocs, setDoc } from "firebase/firestore";
import { expect, it } from "vitest";
import {
  friendPairQueries,
  subscribeFriendPairs,
} from "../../apps/web/src/pages/friendPairQueries";

it("filters unrelated group pairs on the server and streams claimed and standalone updates across batches", async () => {
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates",
    firestore: { host: "127.0.0.1", port: 8080 },
  });
  const uid = "pair-viewer-" + Date.now();
  const claims = Array.from({ length: 15 }, (_, i) => "guest-" + i);
  const pairs = collection(
    env.authenticatedContext(uid, { email_verified: true }).firestore(),
    "pairBalances",
  );
  const save = (
    id: string,
    personLow: string,
    personHigh: string,
    amountMinor: number,
    authorizedUids = [uid],
  ) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const standalone = id === "direct";
      const pairId = uid + id;
      await setDoc(doc(ctx.firestore(), "pairBalances", pairId), {
        pairId,
        personLow,
        personHigh,
        amountMinor,
        authorizedUids,
        personLowName: "A",
        personHighName: "B",
        currency: "INR",
        scopeType: standalone ? "standalone" : "group",
        scopeId: standalone ? "standalone_a__viewer" : "trip",
        groupId: standalone ? null : "trip",
        updatedAt: "2026-01-01T00:00:00Z",
      });
    });
  let stop: (() => void) | undefined;
  try {
    await save("direct", "a", uid, 100);
    await save("group", uid, "z", 200);
    await save("other", "a", "z", 300);
    await save("claimed", "guest-14", "z", 400);
    await save("private", "guest-14", "x", 500, ["other-account"]);
    const queries = friendPairQueries(pairs, uid, claims);
    expect(queries).toHaveLength(2);
    const results = await Promise.all(queries.map((q) => getDocs(q)));
    expect(
      results
        .flatMap((result) => result.docs.map((row) => row.data().amountMinor))
        .sort(),
    ).toEqual([100, 200, 400]);
    const outsider = collection(
      env
        .authenticatedContext("outsider", { email_verified: true })
        .firestore(),
      "pairBalances",
    );
    await assertFails(getDocs(friendPairQueries(outsider, uid, [])[0]!));

    await save("internal", "guest-14", uid, 600);
    const snapshots: number[][] = [];
    let error: unknown;
    stop = subscribeFriendPairs(
      pairs,
      uid,
      claims,
      (rows) => snapshots.push(rows.map((row) => row.amountMinor).sort()),
      (err) => {
        error = err;
      },
    );
    await expect.poll(() => snapshots.at(-1)).toEqual([100, 200, 400]);
    await save("claimed", "guest-14", "z", 450);
    await expect.poll(() => snapshots.at(-1)).toEqual([100, 200, 450]);
    await save("direct", "a", uid, 150);
    await expect.poll(() => snapshots.at(-1)).toEqual([150, 200, 450]);
    expect(error).toBeUndefined();
  } finally {
    stop?.();
    await env.cleanup();
  }
}, 20000);
