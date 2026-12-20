import {
  assertFails,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import { expect, it } from "vitest";
import {
  ledgerQuery,
  ledgerStreams,
  ledgerWindow,
} from "../../apps/web/src/common/ledgerQuery";

it("bounds both histories by transaction date, including ties, and preserves access when paging", async () => {
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates",
    firestore: { host: "127.0.0.1", port: 8080 },
  });
  const uid = "window-" + Date.now();
  const period = ledgerWindow(new Date(2026, 11, 21));
  const previous = ledgerWindow(new Date(2026, 11, 21), 1);
  const viewer = env
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  const outsider = env
    .authenticatedContext("other", { email_verified: true })
    .firestore();
  try {
    const streams = ledgerStreams({ kind: "group", gid: uid, active: false });
    for (const stream of streams) {
      const field =
        stream.name === "expenses" ? "expenseDate" : "settlementDate";
      await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        const batch = writeBatch(db);
        const seed = (suffix: string, date: string) =>
          batch.set(doc(db, stream.name, uid + suffix), {
            groupId: uid,
            authorizedUids: [uid],
            createdAt: "2026-12-21T00:00:00.000Z",
            [field]: date,
          });
        seed("old", new Date(Date.parse(period.since) - 1).toISOString());
        seed("future", period.until);
        seed("tooOld", new Date(Date.parse(previous.since) - 1).toISOString());
        for (let i = 0; i < 26; i++) seed("tie" + i, period.since);
        await batch.commit();
      });
      const source = collection(viewer, stream.name);
      const head = await getDocs(ledgerQuery(source, uid, stream, period));
      expect(head.size).toBe(25);
      expect(head.docs.every((d) => d.data()[field] === period.since)).toBe(
        true,
      );
      const cursor = head.docs.at(-1)!;
      const more = await getDocs(
        ledgerQuery(source, uid, stream, period, cursor),
      );
      expect(more.size).toBe(1);
      expect(new Set([...head.docs, ...more.docs].map((d) => d.id)).size).toBe(
        26,
      );
      const older = await getDocs(ledgerQuery(source, uid, stream, previous));
      expect(older.docs.map((d) => d.id)).toEqual([uid + "old"]);
      const denied = collection(outsider, stream.name);
      await assertFails(getDocs(ledgerQuery(denied, uid, stream, period)));
      await assertFails(getDocs(ledgerQuery(denied, uid, stream, previous)));
    }
  } finally {
    await env.cleanup();
  }
}, 20000);
