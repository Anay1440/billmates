import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { db, getReceiptBucket } from "../../functions/src/admin";
import { cleanupDeletedAccount } from "../../functions/src/api/accountCleanup";
import { executeCreateExpense } from "../../functions/src/ledger/createExpenseCommand";
import { buildOperationId } from "../../functions/src/common/expenseMath";
import { executeDismissFormerGroup } from "../../functions/src/api/dismissFormerGroup";
import { maybeRunDailyCleanup } from "../../functions/src/scheduled/cleanup";
import { isReferencedObject } from "../../functions/src/scheduled/cleanupOrphanStorage";
import { cleanupDeletedRecords, queueExpenseRemoval } from "../../functions/src/scheduled/cleanupDeletedRecords";
import { cleanupEphemeralDocs } from "../../functions/src/scheduled/cleanupEphemeralDocs";
import { cleanupAbandonedUploads } from "../../functions/src/scheduled/cleanupUploads";

vi.hoisted(() => {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
  process.env.GCLOUD_PROJECT = "demo-billmates";
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= "127.0.0.1:9199";
});

const DAY_MS = 24 * 60 * 60 * 1000;

it("cleans abandoned uploads, 90-day deleted records, and ephemeral docs", async () => {
  const nowMs = Date.now();
  const id = randomUUID().slice(0, 8);
  const bucket = getReceiptBucket();

  const attachments = db.collection("expenses").doc().collection("attachments");
  const old = new Date(nowMs - 2 * DAY_MS).toISOString();
  await attachments.doc("abandoned").set({ status: "pending", createdAt: old, updatedAt: old });
  await attachments.doc("renewed").set({
    status: "pending", createdAt: old, updatedAt: old, lastUploadSessionAt: new Date(nowMs).toISOString(),
  });

  // Expired staged receipt + Storage file
  const expiredStagedId = `rcpt_${id}1`;
  const expiredStagedPath = `stagedReceipts/u_${id}/${expiredStagedId}-f1`;
  await bucket.file(expiredStagedPath).save(Buffer.from("old"));
  await db.collection("stagedReceipts").doc(expiredStagedId).set({
    receiptId: expiredStagedId,
    uploadedBy: `u_${id}`,
    storagePath: expiredStagedPath,
    status: "ready",
    expiresAtMs: nowMs - 1000,
    updatedAt: new Date(nowMs - 2 * DAY_MS).toISOString(),
  });

  // Fresh staged receipt (must survive)
  const freshStagedId = `rcpt_${id}2`;
  await db.collection("stagedReceipts").doc(freshStagedId).set({
    receiptId: freshStagedId,
    uploadedBy: `u_${id}`,
    storagePath: `stagedReceipts/u_${id}/${freshStagedId}-f2`,
    status: "ready",
    expiresAtMs: nowMs + DAY_MS,
    updatedAt: new Date(nowMs).toISOString(),
  });

  // Soft-deleted expense > 90d with attachment + Storage file
  const oldExpId = `exp_old_${id}`;
  const oldAttPath = `receipts/${oldExpId}/att_1`;
  await bucket.file(oldAttPath).save(Buffer.from("receipt"));
  const oldExpRef = db.collection("expenses").doc(oldExpId);
  await oldExpRef.set({
    status: "deleted",
    deletedAt: new Date(nowMs - 91 * DAY_MS).toISOString(),
  });
  await oldExpRef.collection("revisions").doc("rev_1").set({ version: 1 });
  await oldExpRef.collection("comments").doc("c_1").set({ body: "hi" });
  await oldExpRef.collection("attachments").doc("att_1").set({
    status: "ready",
    storagePath: oldAttPath,
  });

  // Soft-deleted expense < 90d (must survive)
  const recentExpId = `exp_recent_${id}`;
  await db.collection("expenses").doc(recentExpId).set({
    status: "deleted",
    deletedAt: new Date(nowMs - 10 * DAY_MS).toISOString(),
  });

  // Soft-deleted settlement > 90d
  const oldSetId = `set_old_${id}`;
  await db.collection("settlements").doc(oldSetId).set({
    status: "deleted",
    deletedAt: new Date(nowMs - 91 * DAY_MS).toISOString(),
  });

  // Ephemeral docs: old vs active/fresh
  const actorUid = "late_" + id;
  const retryKey = "offline_" + id;
  const oldOpId = buildOperationId(actorUid, retryKey);
  await db.doc("users/" + actorUid).set({ onboardingCompleted: true });
  const freshOpId = `op_fresh_${id}`;
  await db.collection("operations").doc(oldOpId).set({
    actorUid, result: { receiptText: "Old private result" },
    createdAt: new Date(nowMs - 92 * DAY_MS).toISOString(),
  });
  await db.collection("operations").doc(freshOpId).set({
    createdAt: new Date(nowMs - 10 * DAY_MS).toISOString(),
  });
  const activeRtId = `rt_active_${id}`;
  const rotated = db.collection("oauthRefreshTokens").doc();
  await rotated.set({ revoked: true, rotatedAt: new Date(nowMs - 31 * DAY_MS).toISOString() });
  const oldRevokedRtId = `rt_revoked_${id}`;
  await db.collection("oauthRefreshTokens").doc(activeRtId).set({ revoked: false });
  await db.collection("oauthRefreshTokens").doc(oldRevokedRtId).set({
    revoked: true,
    revokedAt: new Date(nowMs - 31 * DAY_MS).toISOString(),
  });

  await cleanupAbandonedUploads(nowMs);
  expect((await attachments.doc("abandoned").get()).exists).toBe(false);
  expect((await attachments.doc("renewed").get()).exists).toBe(true);
  await cleanupDeletedRecords(nowMs);
  await cleanupEphemeralDocs(nowMs);

  expect((await db.collection("stagedReceipts").doc(expiredStagedId).get()).exists).toBe(false);
  expect((await bucket.file(expiredStagedPath).exists())[0]).toBe(false);
  expect((await db.collection("stagedReceipts").doc(freshStagedId).get()).exists).toBe(true);

  expect((await oldExpRef.get()).exists).toBe(false);
  const removals = await db.collection("ledgerChanges").where("id", "==", oldExpId).get();
  expect(removals.docs[0]?.get("date")).toBeNull();
  expect((await oldExpRef.collection("revisions").doc("rev_1").get()).exists).toBe(false);
  expect((await oldExpRef.collection("comments").doc("c_1").get()).exists).toBe(false);
  expect((await oldExpRef.collection("attachments").doc("att_1").get()).exists).toBe(false);
  expect((await bucket.file(oldAttPath).exists())[0]).toBe(false);
  expect((await db.collection("expenses").doc(recentExpId).get()).exists).toBe(true);
  expect((await db.collection("settlements").doc(oldSetId).get()).exists).toBe(false);

  expect((await db.collection("operations").doc(oldOpId).get()).data()).toEqual({ actorUid, status: "expired" });
  await expect(executeCreateExpense({
    actorUid,
    source: { channel: "web", clientName: "Web", grantId: null },
    rawInput: { retryKey, scopeType: "personal", description: "Coffee", amountMinor: 150, currency: "INR" },
  })).rejects.toMatchObject({ code: "already-exists" });
  expect((await db.collection("operations").doc(freshOpId).get()).exists).toBe(true);
  expect((await rotated.get()).exists).toBe(false);
  expect((await db.collection("oauthRefreshTokens").doc(oldRevokedRtId).get()).exists).toBe(false);
  expect((await db.collection("oauthRefreshTokens").doc(activeRtId).get()).exists).toBe(true);
});

it("dismisses former groups and purges the group when the last member removes it", async () => {
  const id = randomUUID().slice(0, 8);
  const u1 = `u1_${id}`;
  const u2 = `u2_${id}`;
  const groupId = `grp_${id}`;
  const nowIso = new Date().toISOString();
  const avatarPath = `avatars/groups/${groupId}/old.jpg`;
  const bucket = getReceiptBucket();
  await bucket.file(avatarPath).save(Buffer.from("img"));

  await db.collection("users").doc(u1).set({ onboardingCompleted: true });
  await db.collection("users").doc(u2).set({ onboardingCompleted: true });
  await db.collection("groups").doc(groupId).set({
    groupId,
    name: "Old Trip",
    defaultCurrency: "USD",
    simplifyDebts: true,
    archived: true,
    memberUids: [u1, u2],
    activeMemberUids: [],
    memberCount: 0,
    avatarStoragePath: avatarPath,
    createdBy: u1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  await db.collection("groups").doc(groupId).collection("members").doc(u1).set({
    personId: u1,
    kind: "user",
    uid: u1,
    displayName: "U1",
    status: "former",
    joinedAt: nowIso,
    leftAt: nowIso,
    addedBy: u1,
  });

  await db.doc("groups/" + groupId).update({ activeMemberUids: [u1] });
  await expect(executeDismissFormerGroup({ actorUid: u1, rawInput: { groupId } }))
    .rejects.toMatchObject({ code: "failed-precondition" });
  await db.doc("groups/" + groupId).update({ activeMemberUids: [] });

  // First former member removes it: should NOT purge yet.
  const first = await executeDismissFormerGroup({ actorUid: u1, rawInput: { groupId } });
  expect(first.purgeScheduled).toBe(false);
  expect((await db.doc("groups/" + groupId).get()).get("dismissedMemberUids")).toEqual([u1]);
  expect((await db.collection("groups").doc(groupId).get()).get("memberUids")).toEqual([u2]);

  // Last former member removes it: should schedule purge.
  const second = await executeDismissFormerGroup({ actorUid: u2, rawInput: { groupId } });
  expect(second.purgeScheduled).toBe(true);

  await cleanupDeletedRecords(Date.now());
  expect((await db.collection("groups").doc(groupId).get()).exists).toBe(false);
  expect((await bucket.file(avatarPath).exists())[0]).toBe(false);
});

it("gates maybeRunDailyCleanup to once per 24 hours", async () => {
  const nowMs = Date.now();
  await db.doc("maintenance/cleanupState").set({
    lastRunAtMs: nowMs - 1000,
    storagePageToken: null,
  });

  const skipped = await maybeRunDailyCleanup(nowMs);
  expect(skipped.ran).toBe(false);

  await db.doc("maintenance/cleanupState").update({ lastRunAtMs: nowMs - DAY_MS });
  const results = await Promise.all([maybeRunDailyCleanup(nowMs), maybeRunDailyCleanup(nowMs)]);
  expect(results.filter((result) => result.ran)).toHaveLength(1);
});

it("leaves a restored expense and its children intact after stale selection", async () => {
  const id = randomUUID();
  const ref = db.collection("expenses").doc(id);
  await ref.set({ status: "deleted", deletedAt: "2020-01-01T00:00:00.000Z", testId: id });
  const revision = ref.collection("revisions").doc("rev_1");
  await revision.set({ version: 1 });
  const stale = (await db.collection("expenses").where("testId", "==", id).get()).docs[0]!;
  await ref.update({ status: "active", deletedAt: null });
  expect(await queueExpenseRemoval(stale)).toBe(false);
  expect((await ref.get()).get("status")).toBe("active");
  expect((await revision.get()).exists).toBe(true);
  expect((await db.doc("expenseCleanupTasks/" + id).get()).exists).toBe(false);
});

it("resumes interrupted child cleanup and preserves URL-only group pictures", async () => {
  const id = randomUUID();
  const task = db.doc("expenseCleanupTasks/" + id);
  const comment = db.doc("expenses/" + id + "/comments/c1");
  await task.set({ queuedAt: new Date().toISOString() });
  await comment.set({ body: "old" });
  const path = "avatars/groups/" + id + "/live.jpg";
  await db.doc("groups/" + id).set({
    avatarUrl: "https://example.com/o/" + encodeURIComponent(path) + "?alt=media",
  });
  expect(await isReferencedObject(path, Date.now())).toBe(true);
  expect(await isReferencedObject(path + ".old", Date.now())).toBe(false);
  await cleanupDeletedRecords();
  expect((await task.get()).exists).toBe(false);
  expect((await comment.get()).exists).toBe(false);
});

it("anonymizes dismissed memberships and queues a deleted group on final account closure", async () => {
  const uid = randomUUID();
  const ref = db.collection("groups").doc();
  const other = db.collection("groups").doc();
  await db.doc("users/" + uid).set({ onboardingCompleted: true });
  await ref.set({ dismissedMemberUids: [uid], memberUids: ["another"], activeMemberUids: ["another"] });
  await ref.collection("members").doc(uid).set({ uid, status: "former", displayName: "Former" });
  await other.set({ archived: true, memberUids: [uid], activeMemberUids: [], deletedAt: new Date().toISOString() });
  const { anonymizedParticipantId } = await cleanupDeletedAccount(uid);
  expect((await ref.collection("members").doc(uid).get()).exists).toBe(false);
  expect((await ref.collection("members").doc(anonymizedParticipantId).get()).get("uid")).toBeNull();
  expect((await ref.get()).get("dismissedMemberUids")).toEqual([]);
  expect((await other.get()).get("purgeRequestedAt")).toBeTruthy();
});
