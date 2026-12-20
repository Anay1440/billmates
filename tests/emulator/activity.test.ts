import {
  assertFails,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import { expect, it } from "vitest";
import { twoWeekWindow } from "../../apps/web/src/common/dateWindow";
import { drainQueryPages } from "../../apps/web/src/common/drainQueryPages";
import {
  ACTIVITY_PAGE_SIZE,
  activityQuery,
} from "../../apps/web/src/pages/activityQuery";

it("bounds each Activity stream to two-week windows, drains ties, and preserves auth rules", async () => {
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates",
    firestore: { host: "127.0.0.1", port: 8080 },
  });
  const uid = "activity-" + Date.now();
  const anchor = new Date(2026, 11, 21);
  const current = twoWeekWindow(anchor, 0);
  const previous = twoWeekWindow(anchor, 1);
  const viewer = env
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  const outsider = env
    .authenticatedContext("other", { email_verified: true })
    .firestore();
  try {
    for (const name of ["expenses", "settlements", "importActivity"] as const) {
      await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        const batch = writeBatch(db);
        for (let i = 0; i < 26; i++) {
          batch.set(doc(db, name, uid + "-" + String(i).padStart(2, "0")), {
            createdAt: current.since,
            authorizedUids: [uid],
            ...(name === "importActivity"
              ? {}
              : { sourceChannel: i % 2 ? "web" : "mcp" }),
          });
        }
        batch.set(doc(db, name, uid + "-prev"), {
          createdAt: new Date(Date.parse(current.since) - 1).toISOString(),
          authorizedUids: [uid],
          ...(name === "importActivity" ? {} : { sourceChannel: "web" }),
        });
        batch.set(doc(db, name, uid + "-tooOld"), {
          createdAt: new Date(Date.parse(previous.since) - 1).toISOString(),
          authorizedUids: [uid],
          ...(name === "importActivity" ? {} : { sourceChannel: "web" }),
        });
        batch.set(doc(db, name, uid + "-private"), {
          createdAt: current.since,
          authorizedUids: ["other"],
          sourceChannel: "web",
        });
        if (name !== "importActivity") {
          batch.set(doc(db, name, uid + "-import"), {
            createdAt: current.since,
            authorizedUids: [uid],
            sourceChannel: "import",
          });
        }
        await batch.commit();
      });
      const source = collection(viewer, name);
      const drained = await drainQueryPages(
        (cursor) =>
          activityQuery(
            source,
            uid,
            name,
            current,
            cursor
              ? { createdAt: String(cursor.get("createdAt")), id: cursor.id }
              : undefined,
          ),
        ACTIVITY_PAGE_SIZE,
      );
      expect(drained.truncated).toBe(false);
      expect(drained.docs.length).toBe(26);
      expect(new Set(drained.docs.map((d) => d.id)).size).toBe(26);

      const prevSnap = await getDocs(
        activityQuery(source, uid, name, previous),
      );
      expect(prevSnap.docs.map((d) => d.id)).toEqual([uid + "-prev"]);

      await assertFails(
        getDocs(activityQuery(collection(outsider, name), uid, name, current)),
      );
      await assertFails(
        getDocs(activityQuery(collection(outsider, name), uid, name, previous)),
      );
    }
  } finally {
    await env.cleanup();
  }
}, 20000);
