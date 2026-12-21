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
