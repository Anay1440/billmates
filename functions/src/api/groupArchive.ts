import { HttpsError } from "firebase-functions/v2/https";
import { findNextFutureOccurrence, isPersonalGroupId } from "@billmates/core";
import {
  groupActionInputSchema,
  groupSummarySchema,
  recurringExpenseSchema,
  type GroupSummary,
} from "@billmates/schemas";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import {
  buildApprovalParamsDigest,
  consumeMcpApprovalInTx,
} from "../common/approvals";
import type { ExpenseSource } from "../ledger/operations";
import { parseInput } from "../common/auth";
import { runNotifyingTransaction } from "../common/notify";

export async function executeArchiveGroup(args: {
  actorUid: string;
  rawInput: unknown;
  source?: ExpenseSource;
  approvalId?: string;
}): Promise<GroupSummary> {
  const input = parseInput(groupActionInputSchema, args.rawInput);
  if (isPersonalGroupId(input.groupId)) {
    throw new HttpsError(
      "failed-precondition",
      "The Personal group cannot be archived or deleted.",
    );
  }
  const now = new Date().toISOString();

  return runNotifyingTransaction(async (tx, notify) => {
    const groupRef = db.collection("groups").doc(input.groupId);
    const schedulesQuery = db
      .collection("recurringExpenses")
      .where("groupId", "==", input.groupId);
    const [groupSnap, schedulesSnap] = await Promise.all([
      tx.get(groupRef),
      tx.get(schedulesQuery),
    ]);
    if (!groupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    const group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    const activeUids = getActiveMemberUids(group);
    if (!activeUids.includes(args.actorUid)) {
      throw new HttpsError(
        "permission-denied",
        "Only active group members can archive this group.",
      );
    }
    if (group.archived) {
      return group;
    }

    await notify({
      recipientUids: activeUids,
      actorUid: args.actorUid,
      kind: "group_archived",
      title: "Group archived",
      body: `${group.name} is now read-only.`,
      scopeId: group.groupId,
      relatedId: null,
      nowIso: now,
    });

    if (args.source?.channel === "mcp") {
      if (!args.approvalId || !args.source.grantId) {
        throw new HttpsError(
          "permission-denied",
          "Explicit user approval in BillMates is required before archiving a group via MCP.",
        );
      }
      await consumeMcpApprovalInTx({
        tx,
        approvalId: args.approvalId,
        uid: args.actorUid,
        grantId: args.source.grantId,
        action: "archive_group",
        targetId: group.groupId,
        expectedVersion: null,
        paramsDigest: buildApprovalParamsDigest({ groupId: group.groupId }),
        nowIso: now,
      });
    }

    const updated = groupSummarySchema.parse({
      ...group,
      archived: true,
      activeMemberUids: activeUids,
      updatedAt: now,
    });
    tx.set(groupRef, updated);

    for (const schedDoc of schedulesSnap.docs) {
      const parsed = recurringExpenseSchema.safeParse(schedDoc.data());
      if (parsed.success && parsed.data.status === "active") {
        tx.update(schedDoc.ref, {
          status: "paused",
          pausedReason: "archived",
          nextRunAt: null,
          updatedAt: now,
        });
      }
    }

    return updated;
  });
}

export async function executeUnarchiveGroup(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<GroupSummary> {
  const input = parseInput(groupActionInputSchema, args.rawInput);
  if (isPersonalGroupId(input.groupId)) {
    throw new HttpsError(
      "failed-precondition",
      "The Personal group cannot be archived or unarchived.",
    );
  }
  const nowDate = new Date();
  const now = nowDate.toISOString();

  return runNotifyingTransaction(async (tx, notify) => {
    const groupRef = db.collection("groups").doc(input.groupId);
    const schedulesQuery = db
      .collection("recurringExpenses")
      .where("groupId", "==", input.groupId);
    const [groupSnap, schedulesSnap] = await Promise.all([
      tx.get(groupRef),
      tx.get(schedulesQuery),
    ]);
    if (!groupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    const group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    const activeUids = getActiveMemberUids(group);
    if (!activeUids.includes(args.actorUid)) {
      throw new HttpsError(
        "permission-denied",
        "Only active group members can unarchive this group.",
      );
    }
    if (!group.archived) {
      return group;
    }

    await notify({
      recipientUids: activeUids,
      actorUid: args.actorUid,
      kind: "group_unarchived",
      title: "Group unarchived",
      body: `${group.name} is active again.`,
      scopeId: group.groupId,
      relatedId: null,
      nowIso: now,
    });

    const updated = groupSummarySchema.parse({
      ...group,
      archived: false,
      activeMemberUids: activeUids,
      updatedAt: now,
    });
    tx.set(groupRef, updated);

    // Resume schedules paused by archiving at the next future date, skipping archived dates.
    // Leave manually paused or member-departure paused schedules paused.
    for (const schedDoc of schedulesSnap.docs) {
      const parsed = recurringExpenseSchema.safeParse(schedDoc.data());
      if (!parsed.success) continue;
      const sched = parsed.data;
      const shouldResume =
        (sched.status === "paused" && sched.pausedReason === "archived") ||
        (sched.status === "active" &&
          sched.nextRunAt !== null &&
          sched.nextRunAt <= now);
      if (!shouldResume) continue;

      const next = findNextFutureOccurrence({
        anchorDate: sched.anchorDate,
        frequency: sched.frequency,
        timeZone: sched.timeZone,
        endDate: sched.endDate,
        startIndex: sched.nextOccurrenceIndex,
        now: nowDate,
      });

      if (!next) {
        tx.update(schedDoc.ref, {
          status: "ended",
          pausedReason: null,
          nextOccurrenceDate: null,
          nextRunAt: null,
          updatedAt: now,
        });
      } else {
        tx.update(schedDoc.ref, {
          status: "active",
          pausedReason: null,
          nextOccurrenceIndex: next.occurrenceIndex,
          nextOccurrenceDate: next.date,
          nextRunAt: next.runAtIso,
          updatedAt: now,
        });
      }
    }

    return updated;
  });
}
