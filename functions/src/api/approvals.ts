import { HttpsError, onCall } from "firebase-functions/v2/https";
import { z } from "zod";
import {
  approveMcpActionInputSchema,
  mcpApprovalRecordSchema,
} from "@billmates/schemas";
import { db } from "../admin";
import { parseInput, requireVerifiedUser } from "../common/auth";

export const approveMcpAction = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(approveMcpActionInputSchema, request.data);
    const now = new Date().toISOString();

    return db.runTransaction(async (tx) => {
      const ref = db.collection("mcpApprovals").doc(input.approvalId);
      const snap = await tx.get(ref);
      if (!snap.exists) {
        throw new HttpsError("not-found", "Approval request not found.");
      }
      const record = mcpApprovalRecordSchema.parse(snap.data());
      if (record.uid !== actor.uid) {
        throw new HttpsError(
          "permission-denied",
          "You cannot approve another user's action.",
        );
      }
      if (record.status === "consumed") {
        throw new HttpsError(
          "failed-precondition",
          "This approval has already been consumed.",
        );
      }
      if (Date.parse(record.expiresAt) <= Date.now()) {
        throw new HttpsError(
          "deadline-exceeded",
          "This approval request has expired.",
        );
      }

      const nextStatus =
        input.decision === "approve" ? "approved" : "rejected";
      const updated = mcpApprovalRecordSchema.parse({
        ...record,
        status: nextStatus,
        approvedAt: input.decision === "approve" ? now : null,
      });
      tx.set(ref, updated);
      return updated;
    });
  },
);

const markNotificationInputSchema = z.object({
  notificationId: z.string().trim().min(1).optional(),
  markAll: z.boolean().optional(),
});

export const markNotificationRead = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(markNotificationInputSchema, request.data);

    if (input.markAll) {
      const unreadSnap = await db
        .collection("notifications")
        .where("recipientUid", "==", actor.uid)
        .where("read", "==", false)
        .limit(100)
        .get();
      const batch = db.batch();
      for (const docSnap of unreadSnap.docs) {
        batch.update(docSnap.ref, { read: true });
      }
      await batch.commit();
      return { updatedCount: unreadSnap.size };
    }

    if (!input.notificationId) {
      throw new HttpsError(
        "invalid-argument",
        "Provide notificationId or markAll.",
      );
    }

    const ref = db.collection("notifications").doc(input.notificationId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Notification not found.");
    }
    if (snap.data()?.recipientUid !== actor.uid) {
      throw new HttpsError(
        "permission-denied",
        "Cannot update another user's notification.",
      );
    }
    await ref.update({ read: true });
    return { updatedCount: 1 };
  },
);
