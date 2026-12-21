import { auditGroup, auditStandalone } from "../../functions/src/common/auditGroup";
import { readLedgerChanges } from "../../functions/src/api/ledgerSync";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "../../functions/src/admin";
import {
  executeCreateExpense,
  executeDeleteExpense,
  executeDeleteSettlement,
  executeEditExpense,
  executeEditSettlement,
  executeRecordSettlement,
  executeUndoOperation,
} from "../../functions/src/ledger/operations";

vi.hoisted(() => {
  process.env.GCLOUD_PROJECT = "demo-billmates";
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
});

const groupId = randomUUID();
const actorUid = randomUUID();
const friend = randomUUID();
const observer = randomUUID();
const former = randomUUID();
const web = { channel: "web", clientName: "Web", grantId: null } as const;
const mcp = { channel: "mcp", clientName: "Test assistant", grantId: "test" } as const;

beforeAll(async () => {
  const now = new Date().toISOString();
  const batch = db.batch();
  const group = db.collection("groups").doc(groupId);
  const activeMemberUids = [actorUid, friend, observer];
  const memberUids = [...activeMemberUids, former];
  batch.set(group, {
    groupId,
    name: "Trip",
    defaultCurrency: "INR",
    simplifyDebts: false,
    archived: false,
    memberUids,
    activeMemberUids,
    memberCount: activeMemberUids.length,
    createdBy: actorUid,
    createdAt: now,
    updatedAt: now,
  });
  for (const uid of memberUids) {
    const displayName = uid === actorUid ? "Sam" : "Guest";
    batch.set(db.collection("users").doc(uid), { displayName, onboardingCompleted: true });
    batch.set(db.collection("profiles").doc(uid), { displayName });
    batch.set(group.collection("members").doc(uid), {
      personId: uid,
      kind: "user",
      uid,
      displayName,
      username: null,
      status: uid === former ? "former" : "active",
      joinedAt: now,
      leftAt: uid === former ? now : null,
      addedBy: actorUid,
    });
  }
  await batch.commit();
});

async function events(relatedId: string) {
  const records = await db.collection("notifications").where("relatedId", "==", relatedId).get();
  return records.docs.map((record) => record.data());
}

async function retry<T extends { replayed: boolean }>(run: () => Promise<T>) {
  const initial = await run();
  expect(initial.replayed).toBe(false);
  expect((await run()).replayed).toBe(true);
  return initial;
}

function undo(operationId: string) {
  return retry(() => executeUndoOperation({ actorUid, source: web, rawInput: { operationId } }));
}

describe("ledger notifications", () => {
  it("notifies active members once for edits, deletion and undo, excluding the actor", async () => {
    const scope = { kind: "group", active: true, groupId, cursor: null };
    const { cursor } = await readLedgerChanges(observer, scope);
    const create = (retryKey: string) =>
      executeCreateExpense({
        actorUid,
        source: web,
        rawInput: {
          groupId,
          description: "Lunch",
          amountMinor: 5000,
          participantIds: [actorUid, friend],
          retryKey,
        },
      });
    const {
      expense: { expenseId },
    } = await create("lunch");
    const firstRevision = await db.doc("expenses/" + expenseId + "/revisions/rev_1").get();
    expect(firstRevision.get("after.pairAllocations")).toHaveLength(1);
    expect(firstRevision.get("after.expenseDate")).toBeTruthy();
    const [beforeOrAfter, edit] = await Promise.all([auditGroup(groupId), retry(() =>
      executeEditExpense({
        actorUid,
        source: mcp,
        rawInput: { expenseId, expectedVersion: 1, amountMinor: 6000, retryKey: "edit-lunch" },
      }),
    )]);
    expect(beforeOrAfter.status).toBe("ok");
    await undo(edit.operationId);
    const deletion = await retry(() =>
      executeDeleteExpense({
        actorUid,
        source: web,
        rawInput: { expenseId, expectedVersion: 3, retryKey: "delete-lunch" },
      }),
    );
    await undo(deletion.operationId);
    const head = await db.doc("ledgerHeads/" + groupId).get();
    expect(head.get("token")).toHaveLength(20);
    expect(await auditGroup(groupId)).toMatchObject({ status: "ok" });
    const ref = db.doc(["balances/" + groupId, "INR", actorUid].join("_"));
    const original = await ref.get();
    await ref.update({ netMinor: original.get("netMinor") + 1 });
    try {
      expect(await auditGroup(groupId, false)).toMatchObject({ status: "mismatch", projection: 1 });
      expect(await auditGroup(groupId)).toMatchObject({ status: "mismatch", nets: 1 });
    } finally {
      await ref.set(original.data()!);
    }
    const feed = await readLedgerChanges(observer, { ...scope, cursor });
    expect(feed.changes.map(c => c.id)).toEqual(Array(5).fill(expenseId));
    expect((await readLedgerChanges(observer, { ...scope, cursor: feed.cursor })).changes).toEqual([]);
    await expect(readLedgerChanges(former, { ...scope, cursor })).rejects.toMatchObject({ code: "permission-denied" });
    expect((await readLedgerChanges(former, { ...scope, active: false, cursor })).changes).toEqual([]);
    const notifications = await events(expenseId);
    expect(notifications).toHaveLength(10);
    for (const uid of [friend, observer]) {
      const mine = notifications.filter((n) => n.recipientUid === uid);
      expect(mine.map((n) => n.kind).sort()).toEqual([
        "expense",
        "expense_deleted",
        "expense_edited",
        "expense_restored",
        "expense_restored",
      ]);
      expect(mine.every((n) => n.scopeId === groupId)).toBe(true);
      expect(mine.find((n) => n.kind === "expense_edited")?.body).toContain("₹60");
    }

    const second = await create("duplicate-lunch");
    await undo(second.operationId);
    const undone = (await events(second.expense.expenseId)).filter((n) => n.kind === "expense_deleted");
    expect(undone).toHaveLength(2);
    expect(undone.every((n) => n.title.includes("undone"))).toBe(true);
  }, 30000);

  it("uses the new standalone participant set on both edit and restore", async () => {
    const { expense } = await executeCreateExpense({
      actorUid,
      source: web,
      rawInput: {
        scopeType: "standalone",
        currency: "INR",
        description: "Taxi",
        amountMinor: 4000,
        participantIds: [actorUid, friend],
        retryKey: "taxi",
      },
    });
    const edit = await executeEditExpense({
      actorUid,
      source: web,
      rawInput: {
        expenseId: expense.expenseId,
        expectedVersion: 1,
        participantIds: [actorUid, observer],
        retryKey: "edit-taxi",
      },
    });
    await undo(edit.operationId);
    expect(await auditStandalone(actorUid, friend)).toMatchObject({ status: "ok" });
    expect(await auditStandalone(actorUid, observer)).toMatchObject({ status: "ok" });
    const notifications = await events(expense.expenseId);
    expect(notifications).toHaveLength(3);
    expect(notifications).toContainEqual(
      expect.objectContaining({
        recipientUid: observer,
        kind: "expense_edited",
        scopeId: edit.expense.scopeId,
      }),
    );
    expect(notifications).toContainEqual(
      expect.objectContaining({
        recipientUid: friend,
        kind: "expense_restored",
        scopeId: expense.scopeId,
      }),
    );
  }, 30000);

  it("notifies only the counterparty for repayment edits, deletes and undo", async () => {
    const record = (retryKey: string) =>
      executeRecordSettlement({
        actorUid,
        source: web,
        rawInput: {
          groupId,
          fromPersonId: friend,
          toPersonId: actorUid,
          amountMinor: 2000,
          currency: "INR",
          retryKey,
        },
      });
    const {
      settlement: { settlementId },
    } = await record("repay");
    await retry(() =>
      executeEditSettlement({
        actorUid: friend,
        source: web,
        rawInput: { settlementId, expectedVersion: 1, amountMinor: 1500, retryKey: "edit-repay" },
      }),
    );
    await expect(executeEditSettlement({
      actorUid: friend, source: web,
      rawInput: { settlementId, expectedVersion: 1, amountMinor: 900, retryKey: "stale-repay" },
    })).rejects.toMatchObject({ code: "failed-precondition" });
    await retry(() =>
      executeDeleteSettlement({
        actorUid,
        source: web,
        rawInput: { settlementId, expectedVersion: 2, retryKey: "delete-repay" },
      }),
    );
    const notifications = await events(settlementId);
    expect(notifications).toHaveLength(3);
    expect(notifications).toContainEqual(
      expect.objectContaining({
        recipientUid: actorUid,
        kind: "repayment_edited",
        scopeId: groupId,
      }),
    );
    expect(notifications).toContainEqual(
      expect.objectContaining({
        recipientUid: friend,
        kind: "repayment_deleted",
        scopeId: groupId,
      }),
    );
    const second = await record("another-repay");
    await undo(second.operationId);
    const undone = (await events(second.settlement.settlementId)).filter(
      (n) => n.kind === "repayment_deleted",
    );
    expect(undone).toEqual([expect.objectContaining({ recipientUid: friend, title: "Repayment undone" })]);
  }, 30000);

  it("keeps personal edits and undo silent", async () => {
    const { expense } = await executeCreateExpense({
      actorUid,
      source: web,
      rawInput: {
        scopeType: "personal",
        currency: "INR",
        description: "Snack",
        amountMinor: 500,
        retryKey: "snack",
      },
    });
    const edit = await executeEditExpense({
      actorUid,
      source: web,
      rawInput: {
        expenseId: expense.expenseId,
        expectedVersion: 1,
        description: "Tea",
        retryKey: "edit-snack",
      },
    });
    await undo(edit.operationId);
    expect(await events(expense.expenseId)).toEqual([]);
  }, 30000);
});
