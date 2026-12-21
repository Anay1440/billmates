import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { expect, it, vi } from "vitest";
import { db } from "../../functions/src/admin";
import { readLedgerChanges, pruneChanges } from "../../functions/src/api/ledgerSync";
import { logLedgerChange } from "../../functions/src/common/ledgerChanges";

vi.hoisted(() => {
  process.env.GCLOUD_PROJECT = "demo-billmates";
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
});

it("pages a single commit without gaps, isolates users and resets expired cursors", async () => {
  const uid = randomUUID();
  const other = randomUUID();
  for (const id of [uid, other]) await db.collection("users").doc(id).set({ onboardingCompleted: true });
  const scope = { kind: "personal", cursor: null };
  const { cursor } = await readLedgerChanges(uid, scope);
  const batch = db.batch();
  for (let i = 0; i < 103; i++) {
    logLedgerChange(batch, {
      scopeType: "personal", expenseId: String(i), authorizedUids: [uid],
      expenseDate: "2026-01-01T00:00:00.000Z",
    });
  }
  await batch.commit();
  const first = await readLedgerChanges(uid, { ...scope, cursor });
  expect(first.more).toBe(true);
  const second = await readLedgerChanges(uid, { ...scope, cursor: first.cursor });
  expect(second.more).toBe(false);
  expect(new Set([...first.changes, ...second.changes].map(change => change.id)).size).toBe(103);
  expect((await readLedgerChanges(other, { ...scope, cursor })).changes).toEqual([]);
  expect((await readLedgerChanges(uid, { ...scope, cursor: { seconds: 0, nanos: 0 } })).reset).toBe(true);
  const stale = db.collection("ledgerChanges").doc();
  await stale.set({ committed: new Timestamp(1, 0) });
  await pruneChanges();
  expect((await stale.get()).exists).toBe(false);
  expect((await readLedgerChanges(uid, { ...scope, cursor })).changes).toHaveLength(100);
});

it("drains a thousand tied events with a concurrent commit and skips unrelated heads", async () => {
  const uid = randomUUID();
  const groupId = randomUUID();
  await db.doc("users/" + uid).set({ accountStatus: "active" });
  await db.doc("groups/" + groupId).set({ memberUids: [uid], activeMemberUids: [uid] });
  const scope = { kind: "group", groupId, active: true };
  let { cursor } = await readLedgerChanges(uid, { ...scope, cursor: null });
  const write = async (offset: number, count: number) => {
    const batch = db.batch();
    const touched = new Set<string>();
    for (let j = 0; j < count; j++) {
      logLedgerChange(batch, { groupId, expenseId: String(offset + j), authorizedUids: [uid],
        expenseDate: "2020-04-09T00:00:00.000Z" }, [], touched);
    }
    await batch.commit();
    expect(touched.size).toBe(1);
  };
  for (let i = 0; i < 1000; i += 250) await write(i, 250);
  const ids: string[] = [];
  for (let i = 0; i < 12; i++) {
    const page = await readLedgerChanges(uid, { ...scope, cursor });
    expect(page.changes.length).toBeLessThanOrEqual(100);
    ids.push(...page.changes.map(change => change.id));
    cursor = page.cursor;
    if (!i) await write(1000, 1);
    if (!page.more) break;
  }
  expect(ids).toHaveLength(1001);
  expect(new Set(ids).size).toBe(1001);
  expect((await readLedgerChanges(uid, { ...scope, cursor })).changes).toEqual([]);
}, 30000);
