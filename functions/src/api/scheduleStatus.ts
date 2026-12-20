import { findNextFutureOccurrence } from "@billmates/core";
import type { GroupMember, GroupSummary } from "@billmates/schemas";
import {
  groupMemberSchema,
  groupSummarySchema,
  recurringExpenseSchema,
  scheduleActionInputSchema,
  type RecurringExpenseRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing, parseInput } from "../common/auth";
import { stripUndefinedDeep } from "../common/recurringHelpers";
import { runNotifyingTransaction } from "../common/notify";
import { notifyScheduleChange } from "../common/notifyScheduleChange";

async function transitionScheduleStatus(args: {
  actorUid: string;
  scheduleId: string;
  action: "pause" | "resume" | "end";
}): Promise<RecurringExpenseRecord> {
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();

  return runNotifyingTransaction(async (tx, notify) => {
    const schedRef = db.collection("recurringExpenses").doc(args.scheduleId);
    const userRef = db.collection("users").doc(args.actorUid);
    const [schedSnap, userSnap] = await Promise.all([tx.get(schedRef), tx.get(userRef)]);
    if (!schedSnap.exists) {
      throw new HttpsError("not-found", "Recurring schedule not found.");
    }
    assertAccountNotClosing(userSnap.data() as Record<string, unknown>);
    const sched = recurringExpenseSchema.parse(schedSnap.data());

    let group: GroupSummary | null = null;
    let members: GroupMember[] = [];
    if (sched.scopeType === "group" && sched.groupId) {
      const [gSnap, mSnap] = await Promise.all([
        tx.get(db.collection("groups").doc(sched.groupId)),
        tx.get(db.collection("groups").doc(sched.groupId).collection("members")),
      ]);
      if (!gSnap.exists) throw new HttpsError("not-found", "Group not found.");
      group = groupSummarySchema.parse({ ...gSnap.data(), groupId: gSnap.id });
      const activeUids = group.activeMemberUids ?? group.memberUids;
      if (!activeUids.includes(args.actorUid)) {
        throw new HttpsError("permission-denied", "Only active group members can manage group schedules.");
      }
      if (group.archived) {
        throw new HttpsError("failed-precondition", "This group is archived and read-only.");
      }
      members = mSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
      if (args.action === "resume") {
        const activeIds = new Set(
          members
            .filter((m) => m.status === "active")
            .map((m) => m.personId),
        );
        const missing = sched.participantIds.some((pid) => !activeIds.has(pid));
        if (missing) {
          throw new HttpsError(
            "failed-precondition",
            "A participant in this schedule is no longer active in the group. Edit future participants before resuming.",
          );
        }
      }
    } else if (sched.scopeType === "personal") {
      if (sched.createdBy !== args.actorUid) {
        throw new HttpsError("permission-denied", "Access denied.");
      }
    } else if (!sched.authorizedUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "Access denied.");
    }

    if (sched.status === "ended") {
      throw new HttpsError("failed-precondition", "Ended schedules cannot be changed.");
    }

    let updated: RecurringExpenseRecord;
    if (args.action === "pause") {
      updated = recurringExpenseSchema.parse({
        ...sched,
        status: "paused",
        pausedReason: "manual",
        nextRunAt: null,
        updatedAt: nowIso,
      });
    } else if (args.action === "end") {
      updated = recurringExpenseSchema.parse({
        ...sched,
        status: "ended",
        pausedReason: null,
        nextOccurrenceDate: null,
        nextRunAt: null,
        updatedAt: nowIso,
      });
    } else {
      const next = findNextFutureOccurrence({
        anchorDate: sched.anchorDate,
        frequency: sched.frequency,
        timeZone: sched.timeZone,
        endDate: sched.endDate,
        startIndex: sched.nextOccurrenceIndex,
        now: nowDate,
      });
      if (!next) {
        updated = recurringExpenseSchema.parse({
          ...sched,
          status: "ended",
          pausedReason: null,
          nextOccurrenceDate: null,
          nextRunAt: null,
          updatedAt: nowIso,
        });
      } else {
        updated = recurringExpenseSchema.parse({
          ...sched,
          status: "active",
          pausedReason: null,
          nextOccurrenceIndex: next.occurrenceIndex,
          nextOccurrenceDate: next.date,
          nextRunAt: next.runAtIso,
          updatedAt: nowIso,
        });
      }
    }

    const cleanUpdated = stripUndefinedDeep(updated);
    if (updated.status !== sched.status) {
      const action = updated.status === "active" ? "resumed" : updated.status;
      await notifyScheduleChange(notify, action, updated, args.actorUid, nowIso, members);
    }
    tx.set(schedRef, cleanUpdated);
    return cleanUpdated;
  });
}

export async function executePauseSchedule(args: { actorUid: string; rawInput: unknown }) {
  const input = parseInput(scheduleActionInputSchema, args.rawInput);
  return transitionScheduleStatus({
    actorUid: args.actorUid,
    scheduleId: input.scheduleId,
    action: "pause",
  });
}

export async function executeResumeSchedule(args: { actorUid: string; rawInput: unknown }) {
  const input = parseInput(scheduleActionInputSchema, args.rawInput);
  return transitionScheduleStatus({
    actorUid: args.actorUid,
    scheduleId: input.scheduleId,
    action: "resume",
  });
}

export async function executeEndSchedule(args: { actorUid: string; rawInput: unknown }) {
  const input = parseInput(scheduleActionInputSchema, args.rawInput);
  return transitionScheduleStatus({
    actorUid: args.actorUid,
    scheduleId: input.scheduleId,
    action: "end",
  });
}

export async function executeDeleteSchedule(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<{ deleted: true; scheduleId: string }> {
  const input = parseInput(scheduleActionInputSchema, args.rawInput);

  const nowIso = new Date().toISOString();
  return runNotifyingTransaction(async (tx, notify) => {
    const schedRef = db.collection("recurringExpenses").doc(input.scheduleId);
    const userRef = db.collection("users").doc(args.actorUid);
    const [schedSnap, userSnap] = await Promise.all([tx.get(schedRef), tx.get(userRef)]);
    if (!schedSnap.exists) {
      throw new HttpsError("not-found", "Recurring schedule not found.");
    }
    assertAccountNotClosing(userSnap.data() as Record<string, unknown>);
    const sched = recurringExpenseSchema.parse(schedSnap.data());

    let members: GroupMember[] = [];
    if (sched.scopeType === "group" && sched.groupId) {
      const gSnap = await tx.get(db.collection("groups").doc(sched.groupId));
      if (!gSnap.exists) throw new HttpsError("not-found", "Group not found.");
      const group = groupSummarySchema.parse({ ...gSnap.data(), groupId: gSnap.id });
      const activeUids = group.activeMemberUids ?? group.memberUids;
      if (!activeUids.includes(args.actorUid)) {
        throw new HttpsError("permission-denied", "Only active group members can delete group schedules.");
      }
      if (group.archived) {
        throw new HttpsError("failed-precondition", "This group is archived and read-only.");
      }
      const refs = sched.participantIds.map((id) => gSnap.ref.collection("members").doc(id));
      const snapshots = await tx.getAll(...refs);
      members = snapshots.filter((s) => s.exists).map((s) => groupMemberSchema.parse(s.data()));
    } else if (sched.scopeType === "personal") {
      if (sched.createdBy !== args.actorUid) {
        throw new HttpsError("permission-denied", "Access denied.");
      }
    } else if (!sched.authorizedUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "Access denied.");
    }

    await notifyScheduleChange(notify, "deleted", sched, args.actorUid, nowIso, members);
    tx.delete(schedRef);
    return { deleted: true as const, scheduleId: input.scheduleId };
  });
}
