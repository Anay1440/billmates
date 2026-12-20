import { standaloneAccess } from "../common/standalonePeople";
import { isDeepStrictEqual } from "node:util";
import { runNotifyingTransaction } from "../common/notify";
import { notifyScheduleChange } from "../common/notifyScheduleChange";
import { computeOccurrenceDate, isValidIsoDate, isValidTimeZone, localDateToRunAtIso } from "@billmates/core";
import type { GroupMember, GroupSummary } from "@billmates/schemas";
import {
  groupMemberSchema,
  groupSummarySchema,
  recurringExpenseSchema,
  updateScheduleInputSchema,
  type RecurringExpenseRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { computeExpenseFromSpec, normalizeTags, type LedgerPerson } from "../common/helpers";
import { assertAccountNotClosing, parseInput } from "../common/auth";
import { collectScheduleParticipantIds, stripUndefinedDeep } from "../common/recurringHelpers";
export * from "./scheduleStatus";

export async function executeUpdateSchedule(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<RecurringExpenseRecord> {
  const input = parseInput(updateScheduleInputSchema, args.rawInput);
  if (input.timeZone && !isValidTimeZone(input.timeZone)) {
    throw new HttpsError("invalid-argument", "Select a valid time zone.");
  }
  if (input.endDate && !isValidIsoDate(input.endDate)) {
    throw new HttpsError("invalid-argument", "Enter a valid end date.");
  }

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();

  return runNotifyingTransaction(async (tx, notify) => {
    const schedRef = db.collection("recurringExpenses").doc(input.scheduleId);
    const userRef = db.collection("users").doc(args.actorUid);
    const [schedSnap, userSnap] = await Promise.all([tx.get(schedRef), tx.get(userRef)]);
    if (!schedSnap.exists) {
      throw new HttpsError("not-found", "Recurring schedule not found.");
    }
    assertAccountNotClosing(userSnap.data() as Record<string, unknown>);
    const sched = recurringExpenseSchema.parse(schedSnap.data());
    if (sched.status === "ended") {
      throw new HttpsError("failed-precondition", "Ended schedules cannot be modified.");
    }

    let group: GroupSummary | null = null;
    const peopleByPersonId = new Map<string, LedgerPerson>();
    const peopleByUid = new Map<string, LedgerPerson>();

    if (sched.scopeType === "group" && sched.groupId) {
      const groupRef = db.collection("groups").doc(sched.groupId);
      const [gSnap, mSnap] = await Promise.all([tx.get(groupRef), tx.get(groupRef.collection("members"))]);
      if (!gSnap.exists) throw new HttpsError("not-found", "Group not found.");
      group = groupSummarySchema.parse({ ...gSnap.data(), groupId: gSnap.id });
      const activeUids = group.activeMemberUids ?? group.memberUids;
      if (!activeUids.includes(args.actorUid)) {
        throw new HttpsError("permission-denied", "Only active group members can update group schedules.");
      }
      if (group.archived) {
        throw new HttpsError("failed-precondition", "This group is archived and read-only.");
      }
      for (const mDoc of mSnap.docs) {
        const m: GroupMember = groupMemberSchema.parse(mDoc.data());
        const p: LedgerPerson = {
          personId: m.personId,
          uid: m.uid,
          displayName: m.displayName,
          status: m.status,
        };
        peopleByPersonId.set(p.personId, p);
        if (m.uid) peopleByUid.set(m.uid, p);
      }
    } else if (sched.scopeType === "personal") {
      if (sched.createdBy !== args.actorUid) {
        throw new HttpsError("permission-denied", "Only the owner can update a personal schedule.");
      }
      const self: LedgerPerson = {
        personId: args.actorUid,
        uid: args.actorUid,
        displayName: String(userSnap.data()?.displayName ?? "You"),
        status: "active",
      };
      peopleByPersonId.set(args.actorUid, self);
      peopleByUid.set(args.actorUid, self);
    } else {
      if (!sched.authorizedUids.includes(args.actorUid)) {
        throw new HttpsError("permission-denied", "Only participants can update this schedule.");
      }
      const extraIds = collectScheduleParticipantIds({
        actorUid: args.actorUid,
        scopeType: "standalone",
        payerId: input.payerId ?? sched.payerId ?? undefined,
        contributions: input.contributions ?? sched.contributions,
        participantIds: input.participantIds ?? sched.participantIds,
        exactShares: input.exactShares ?? sched.exactShares,
        percentageShares: input.percentageShares ?? sched.percentageShares,
        weightedShares: input.weightedShares ?? sched.weightedShares,
        itemized: input.itemized ?? sched.itemized,
      });
      const [profSnaps, guestSnaps] = await Promise.all([
        Promise.all(extraIds.map((id) => tx.get(db.collection("profiles").doc(id)))),
        Promise.all(extraIds.map((id) => tx.get(db.collection("guests").doc(id)))),
      ]);
      for (let i = 0; i < extraIds.length; i += 1) {
        const ps = profSnaps[i]!;
        const gs = guestSnaps[i]!;
        if (ps.exists) {
          const person: LedgerPerson = {
            personId: ps.id,
            uid: ps.id,
            displayName: String(ps.data()?.displayName ?? "Member"),
            status: "active",
          };
          peopleByPersonId.set(person.personId, person);
          peopleByUid.set(person.personId, person);
        } else if (gs.exists) {
          const claimedUid =
            typeof gs.data()?.claimedByUid === "string" ? (gs.data()?.claimedByUid as string) : null;
          if (
            !sched.participantIds.includes(gs.id) &&
            gs.data()?.createdBy !== args.actorUid &&
            claimedUid !== args.actorUid
          )
            throw new HttpsError("permission-denied", "You can only add guests you created or claimed.");
          const person: LedgerPerson = {
            personId: gs.id,
            uid: claimedUid,
            displayName: String(gs.data()?.displayName ?? "Guest"),
            status: "active",
          };
          peopleByPersonId.set(person.personId, person);
          if (claimedUid) peopleByUid.set(claimedUid, person);
        }
      }
    }

    const nextMethod = input.splitMethod ?? sched.splitMethod;
    const nextAmount = input.amountMinor ?? sched.amountMinor;
    const nextPayerId =
      input.payerId !== undefined
        ? input.payerId
        : input.contributions !== undefined
          ? undefined
          : (sched.payerId ?? undefined);
    const nextContributions =
      input.contributions !== undefined
        ? input.contributions
        : input.payerId !== undefined
          ? undefined
          : sched.contributions;
    const nextExactShares =
      nextMethod === "exact" ? (input.exactShares ?? sched.exactShares) : undefined;
    const nextPercentageShares =
      nextMethod === "percentage" ? (input.percentageShares ?? sched.percentageShares) : undefined;
    const nextWeightedShares =
      nextMethod === "shares" ? (input.weightedShares ?? sched.weightedShares) : undefined;
    const nextItemized =
      nextMethod === "itemized" ? (input.itemized ?? sched.itemized) : undefined;

    const computed = computeExpenseFromSpec({
      spec:
        sched.scopeType === "personal"
          ? {
              splitMethod: "equal",
              amountMinor: nextAmount,
              payerId: args.actorUid,
              participantIds: [args.actorUid],
            }
          : {
              splitMethod: nextMethod,
              amountMinor: nextMethod === "itemized" ? input.amountMinor : nextAmount,
              payerId: nextPayerId,
              contributions: nextContributions,
              participantIds:
                input.participantIds ??
                (nextMethod === "equal" ? (sched.equalShareIds ?? sched.participantIds) : undefined),
              exactShares: nextExactShares,
              percentageShares: nextPercentageShares,
              weightedShares: nextWeightedShares,
              itemized: nextItemized,
            },
      defaultPayerPersonId: sched.createdBy,
      peopleByPersonId,
      peopleByUid,
      requireActiveStatus: sched.scopeType === "group",
    });

    if (
      sched.scopeType === "standalone" &&
      (!computed.participantIds.some((id) => peopleByPersonId.get(id)?.uid === sched.createdBy) ||
        computed.participantIds.length < 2)
    )
      throw new HttpsError(
        "invalid-argument",
        "A standalone schedule requires its creator and another participant.",
      );
    const nextFrequency = input.frequency ?? sched.frequency;
    const nextTimeZone = input.timeZone ?? sched.timeZone;
    const nextEndDate = input.endDate === undefined ? sched.endDate : (input.endDate ?? null);
    if (nextEndDate && nextEndDate < sched.anchorDate) {
      throw new HttpsError("invalid-argument", "End date cannot precede the schedule anchor date.");
    }

    const nextOccurrenceDate = computeOccurrenceDate(
      sched.anchorDate,
      nextFrequency,
      sched.nextOccurrenceIndex,
    );
    let nextStatus: "active" | "paused" | "ended" = sched.status;
    let nextRunAt = sched.nextRunAt;
    if (nextEndDate && nextOccurrenceDate > nextEndDate) {
      nextStatus = "ended";
      nextRunAt = null;
    } else if (nextStatus === "active") {
      nextRunAt = localDateToRunAtIso(nextOccurrenceDate, nextTimeZone);
    }

    const updated = recurringExpenseSchema.parse({
      ...sched,
      ...(sched.scopeType === "standalone"
        ? standaloneAccess(computed.participantIds, peopleByPersonId)
        : {}),
      description: input.description ?? sched.description,
      amountMinor: computed.totalMinor,
      currency: input.currency ?? sched.currency,
      splitMethod: computed.splitMethod,
      payerId: nextPayerId ?? null,
      contributions: nextContributions,
      participantIds: computed.participantIds,
      equalShareIds:
        computed.splitMethod === "equal" ? (computed.splitDetails.participantIds as string[]) : undefined,
      exactShares: nextExactShares,
      percentageShares: nextPercentageShares,
      weightedShares: nextWeightedShares,
      itemized: nextItemized,
      category: input.category ?? sched.category,
      tags: input.tags !== undefined ? normalizeTags(input.tags) : sched.tags,
      frequency: nextFrequency,
      timeZone: nextTimeZone,
      endDate: nextEndDate,
      nextOccurrenceDate: nextStatus === "ended" ? null : nextOccurrenceDate,
      nextRunAt,
      status: nextStatus,
      updatedAt: nowIso,
    });

    const cleanUpdated = stripUndefinedDeep(updated);
    if (isDeepStrictEqual(cleanUpdated, stripUndefinedDeep({ ...sched, updatedAt: nowIso }))) return sched;
    await notifyScheduleChange(
      notify, updated.status === "ended" ? "ended" : "edited", updated, args.actorUid, nowIso,
      peopleByPersonId.values(),
    );
    tx.set(schedRef, cleanUpdated);
    return cleanUpdated;
  });
}
