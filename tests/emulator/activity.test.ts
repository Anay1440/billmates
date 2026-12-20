import {
  assertFails,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import { expect, it } from "vitest";
import { activityQuery } from "../../apps/web/src/pages/activityQuery";

it("bounds each Activity stream and keeps authorization and source filters on older pages", async () => {
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates",
    firestore: { host: "127.0.0.1", port: 8080 },
  });
  const uid = "activity-" + Date.now();
  const createdAt = "2026-05-01T00:00:00Z";
  const viewer = env
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  const outsider = env
    .authenticatedContext("other", { email_verified: true })
    .firestore();
  try {
    for (const name of ["expenses", "settlements", "importActivity"] as const) {
      const size = name === "expenses" ? 10 : 5;
      await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        const batch = writeBatch(db);
        for (let i = 0; i <= size; i++) {
          batch.set(doc(db, name, uid + "-" + String(i).padStart(2, "0")), {
            createdAt,
            authorizedUids: [uid],
            ...(name === "importActivity"
              ? {}
              : { sourceChannel: i % 2 ? "web" : "mcp" }),
          });
        }
        batch.set(doc(db, name, uid + "-private"), {
          createdAt,
          authorizedUids: ["other"],
          sourceChannel: "web",
        });
        if (name !== "importActivity") {
          batch.set(doc(db, name, uid + "-import"), {
            createdAt,
            authorizedUids: [uid],
            sourceChannel: "import",
          });
        }
        await batch.commit();
      });
      const source = collection(viewer, name);
      const head = await getDocs(activityQuery(source, uid, name));
      expect(head.size).toBe(size);
      const cursor = { createdAt, id: head.docs.at(-1)!.id };
      const tail = await getDocs(activityQuery(source, uid, name, cursor));
      expect(tail.docs.map((row) => row.id)).toEqual([uid + "-00"]);
      await assertFails(
        getDocs(activityQuery(collection(outsider, name), uid, name, cursor)),
      );
    }
  } finally {
    await env.cleanup();
  }
}, 20000);
