import {
  assertFails,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, setDoc, getDocs, writeBatch } from "firebase/firestore";
import { expect, it } from "vitest";
import { twoWeekWindow } from "../../apps/web/src/common/dateWindow";
import { drainQueryPages } from "../../apps/web/src/common/drainQueryPages";
import {
  LEDGER_PAGE_SIZE,
  ledgerQuery,
  ledgerStreams,
} from "../../apps/web/src/common/ledgerQuery";

it("bounds both histories by two-week windows, drains ties cleanly, and preserves access", async () => {
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates",
    firestore: { host: "127.0.0.1", port: 8080 },
  });
  const uid = "window-" + Date.now();
  const anchor = new Date(2026, 11, 21);
  const period = twoWeekWindow(anchor, 0);
  const previous = twoWeekWindow(anchor, 1);
  const viewer = env
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  const outsider = env
    .authenticatedContext("other", { email_verified: true })
    .firestore();
  try {
    await assertFails(getDocs(collection(viewer, "ledgerChanges")));
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), "groups", uid), { activeMemberUids: [uid], memberUids: [uid, "other"] });
    });
    await getDoc(doc(viewer, "ledgerHeads", uid));
    await getDoc(doc(viewer, "users", uid, "ledgerHeads", "friend"));
    await assertFails(getDoc(doc(outsider, "ledgerHeads", uid)));
    await assertFails(getDoc(doc(outsider, "users", uid, "ledgerHeads", "friend")));
    await assertFails(getDocs(collection(viewer, "ledgerHeads")));
    await assertFails(setDoc(doc(viewer, "ledgerHeads", uid), { token: "forged" }));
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
      const drained = await drainQueryPages(
        (cursor) => ledgerQuery(source, uid, stream, period, cursor),
        LEDGER_PAGE_SIZE,
      );
      expect(drained.truncated).toBe(false);
      expect(drained.docs.length).toBe(26);
      expect(new Set(drained.docs.map((d) => d.id)).size).toBe(26);
      expect(drained.docs.every((d) => d.data()[field] === period.since)).toBe(
        true,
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
