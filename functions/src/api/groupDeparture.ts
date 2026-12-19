import { isPersonalGroupId } from "@billmates/core";
import type { GroupMember, GroupSummary } from "@billmates/schemas";
import {
  groupActionInputSchema,
  groupMemberSchema,
  groupSummarySchema,
  recurringExpenseSchema,
  removeGroupMemberInputSchema,
  type NotificationRecord,
} from "@billmates/schemas";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import { buildApprovalParamsDigest, consumeMcpApprovalInTx } from "../common/approvals";
import type { ExpenseSource } from "../ledger/operations";
import { dispatchWebPushNotifications, writeNotificationInTx } from "../triggers/notifications";
import { parseInput } from "../common/auth";
async function transitionMemberToFormer(args: {
  actorUid: string;
  groupId: string;
  personId: string;
  source?: ExpenseSource;
  approvalId?: string;
  approvalAction: "remove_member" | "leave_group";
}): Promise<{ group: GroupSummary; member: GroupMember }> {
  if (isPersonalGroupId(args.groupId)) {
    throw new HttpsError(
      "failed-precondition",
      "Cannot leave or remove members from the Personal group.",
    );
  }
  const now = new Date().toISOString();

  const txOutcome = await db.runTransaction(async (tx) => {
    const groupRef = db.collection("groups").doc(args.groupId);
    const balancesQuery = db.collection("balances").where("groupId", "==", args.groupId);
    const pairBalancesQuery = db.collection("pairBalances").where("groupId", "==", args.groupId);
    const schedulesQuery = db.collection("recurringExpenses").where("groupId", "==", args.groupId);

    const [groupSnap, membersSnap, balancesSnap, pairBalancesSnap, schedulesSnap] = await Promise.all([
      tx.get(groupRef),
      tx.get(groupRef.collection("members")),
      tx.get(balancesQuery),
      tx.get(pairBalancesQuery),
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
      throw new HttpsError("permission-denied", "Only active group members can change membership.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }

    const members = membersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
    const target = members.find((m) => m.personId === args.personId || m.uid === args.personId);
    if (!target) {
      throw new HttpsError("not-found", "Member not found in this group.");
    }
    if (target.status === "former") {
      return {
        result: { group, member: target },
        notifications: [] as NotificationRecord[],
      };
    }

    const activeMembers = members.filter((m) => m.status === "active");
    if (activeMembers.length <= 1) {
      throw new HttpsError("failed-precondition", "Cannot remove the last active member from a group.");
    }
    if (target.uid && activeUids.filter((u) => u !== target.uid).length === 0) {
      throw new HttpsError(
        "failed-precondition",
        "At least one registered active member must remain in the group.",
      );
    }

    if (args.source?.channel === "mcp") {
      if (!args.approvalId || !args.source.grantId) {
        throw new HttpsError(
          "permission-denied",
          "Explicit user approval in BillMates is required before removing or leaving a group via MCP.",
        );
      }
      await consumeMcpApprovalInTx({
        tx,
        approvalId: args.approvalId,
        uid: args.actorUid,
        grantId: args.source.grantId,
        action: args.approvalAction,
        targetId: args.approvalAction === "leave_group" ? args.groupId : target.personId,
        expectedVersion: null,
        paramsDigest: buildApprovalParamsDigest(
          args.approvalAction === "leave_group"
            ? { groupId: args.groupId }
            : { groupId: args.groupId, personId: target.personId },
        ),
        nowIso: now,
      });
    }

    // Read schedule creators' user docs before writing anything.
    const schedulesToPause = schedulesSnap.docs
      .map((d) => recurringExpenseSchema.safeParse(d.data()))
      .filter((r) => r.success)
      .map((r) => r.data)
      .filter(
        (sched) =>
          sched.status === "active" &&
          (sched.participantIds.includes(target.personId) ||
            (target.uid ? sched.participantIds.includes(target.uid) : false) ||
            sched.payerId === target.personId ||
            (sched.contributions ?? []).some((c) => c.personId === target.personId)),
      );
    const creatorUids = Array.from(new Set(schedulesToPause.map((s) => s.createdBy)));
    const creatorSnaps = await Promise.all(creatorUids.map((uid) => tx.get(db.collection("users").doc(uid))));
    const creatorByUid = new Map(creatorUids.map((uid, idx) => [uid, creatorSnaps[idx]!]));

    const updatedMember = groupMemberSchema.parse({
      ...target,
      status: "former",
      leftAt: now,
    });

    const nextActiveUids = target.uid ? activeUids.filter((u) => u !== target.uid) : activeUids;
    const nextMemberCount = activeMembers.length - 1;

    const updatedGroup = groupSummarySchema.parse({
      ...group,
      activeMemberUids: nextActiveUids,
      memberCount: nextMemberCount,
      updatedAt: now,
    });

    tx.set(groupRef, updatedGroup);
    tx.set(groupRef.collection("members").doc(target.personId), updatedMember);

    // Restrict balance & pairBalance read access so the departing member keeps
    // access to their own balances/obligations and cannot see others' later activity.
    if (target.uid) {
      const departingUid = target.uid;
      for (const balDoc of balancesSnap.docs) {
        const data = balDoc.data() as Record<string, unknown>;
        if (data.personId !== target.personId) {
          tx.update(balDoc.ref, {
            authorizedUids: FieldValue.arrayRemove(departingUid),
          });
        }
      }
      for (const pairDoc of pairBalancesSnap.docs) {
        const data = pairDoc.data() as Record<string, unknown>;
        if (data.personLow !== target.personId && data.personHigh !== target.personId) {
          tx.update(pairDoc.ref, {
            authorizedUids: FieldValue.arrayRemove(departingUid),
          });
        }
      }
      for (const schedDoc of schedulesSnap.docs) {
        tx.update(schedDoc.ref, {
          authorizedUids: FieldValue.arrayRemove(departingUid),
        });
      }
    }

    const notifications: NotificationRecord[] = [];
    for (const sched of schedulesToPause) {
      tx.update(db.collection("recurringExpenses").doc(sched.scheduleId), {
        status: "paused",
        pausedReason: "member_left",
        nextRunAt: null,
        updatedAt: now,
      });
      const cSnap = creatorByUid.get(sched.createdBy);
      const written = writeNotificationInTx({
        tx,
        recipientUserData: cSnap?.data() as Record<string, unknown> | undefined,
        payload: {
          recipientUid: sched.createdBy,
          kind: "recurring_paused",
          title: "Recurring expense paused",
          body: `"${sched.description}" in ${group.name} was paused because ${target.displayName} left the group.`,
          scopeId: group.groupId,
          relatedId: sched.scheduleId,
          eventOccurredAt: now,
        },
        nowIso: now,
      });
      if (written) notifications.push(written);
    }

    return {
      result: { group: updatedGroup, member: updatedMember },
      notifications,
    };
  });

  if (txOutcome.notifications.length > 0) {
    await dispatchWebPushNotifications(txOutcome.notifications);
  }
  return txOutcome.result;
}

export async function executeRemoveGroupMember(args: {
  actorUid: string;
  rawInput: unknown;
  source?: ExpenseSource;
  approvalId?: string;
}): Promise<{ group: GroupSummary; member: GroupMember }> {
  const input = parseInput(removeGroupMemberInputSchema, args.rawInput);
  return transitionMemberToFormer({
    actorUid: args.actorUid,
    groupId: input.groupId,
    personId: input.personId,
    source: args.source,
    approvalId: args.approvalId,
    approvalAction: "remove_member",
  });
}

export async function executeLeaveGroup(args: {
  actorUid: string;
  rawInput: unknown;
  source?: ExpenseSource;
  approvalId?: string;
}): Promise<{ group: GroupSummary; member: GroupMember }> {
  const input = parseInput(groupActionInputSchema, args.rawInput);
  return transitionMemberToFormer({
    actorUid: args.actorUid,
    groupId: input.groupId,
    personId: args.actorUid,
    source: args.source,
    approvalId: args.approvalId,
    approvalAction: "leave_group",
  });
}
