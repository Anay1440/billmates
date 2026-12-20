import { isPersonalGroupId } from "@billmates/core";
import type { GroupMember, GroupSummary } from "@billmates/schemas";
import {
  groupActionInputSchema,
  groupMemberSchema,
  groupSummarySchema,
  recurringExpenseSchema,
  removeGroupMemberInputSchema,
} from "@billmates/schemas";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import { buildApprovalParamsDigest, consumeMcpApprovalInTx } from "../common/approvals";
import type { ExpenseSource } from "../ledger/operations";
import { runNotifyingTransaction } from "../common/notify";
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

  return runNotifyingTransaction(async (tx, notify) => {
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
      return { group, member: target };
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

    // Prepare notifications before consuming an MCP approval, which writes to the transaction.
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
    const leaving = target.uid === args.actorUid;
    await notify({
      recipientUids: activeUids,
      actorUid: args.actorUid,
      kind: leaving ? "group_member_left" : "group_member_removed",
      title: leaving ? "Member left" : "Member removed",
      body: leaving
        ? `${target.displayName} left ${group.name}.`
        : `${target.displayName} was removed from ${group.name}.`,
      scopeId: group.groupId,
      relatedId: target.personId,
      nowIso: now,
    });
    for (const sched of schedulesToPause) {
      await notify({
        recipientUids: [sched.createdBy],
        actorUid: args.actorUid,
        kind: "recurring_paused",
        title: "Recurring expense paused",
        body: `"${sched.description}" in ${group.name} was paused because ${target.displayName} left the group.`,
        scopeId: group.groupId,
        relatedId: sched.scheduleId,
        nowIso: now,
      });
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

    for (const sched of schedulesToPause) {
      tx.update(db.collection("recurringExpenses").doc(sched.scheduleId), {
        status: "paused",
        pausedReason: "member_left",
        nextRunAt: null,
        updatedAt: now,
      });
    }

    return { group: updatedGroup, member: updatedMember };
  });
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
