import {
  computeOccurrenceDate,
  getTodayInTimeZone,
  isValidIsoDate,
  isValidTimeZone,
  localDateToRunAtIso,
} from "@billmates/core";
import type { CreateScheduleInput } from "@billmates/schemas";
import {
  createScheduleInputSchema,
  createScheduleResultSchema,
  recurringExpenseSchema,
  type NotificationRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { buildInputDigest, buildOperationId, normalizeTags } from "../common/helpers";
import { createExpenseInTx, type ExpenseSource } from "../ledger/operations";
import { dispatchWebPushNotifications } from "../triggers/notifications";
import { runNotifyingTransaction } from "../common/notify";
import { notifyScheduleChange } from "../common/notifyScheduleChange";
import { assertAccountNotClosing, parseInput } from "../common/auth";
import {
  buildExpenseInputFromSchedule,
  collectScheduleParticipantIds,
  stripUndefinedDeep,
} from "../common/recurringHelpers";
import { resolveScheduleParticipants } from "./resolveScheduleParticipants";

export async function executeCreateSchedule(args: {
  actorUid: string;
  rawInput: unknown;
  source: ExpenseSource;
}) {
  const input: CreateScheduleInput = parseInput(createScheduleInputSchema, args.rawInput);
  if (input.scopeType === "group" && !input.groupId) {
    throw new HttpsError("invalid-argument", "Select a group.");
  }
  if (!isValidIsoDate(input.firstDate)) {
    throw new HttpsError("invalid-argument", "Enter a valid start date.");
  }
  if (!isValidTimeZone(input.timeZone)) {
    throw new HttpsError("invalid-argument", "Select a valid time zone.");
  }
  if (input.endDate) {
    if (!isValidIsoDate(input.endDate)) {
      throw new HttpsError("invalid-argument", "Enter a valid end date.");
    }
    if (input.endDate < input.firstDate) {
      throw new HttpsError("invalid-argument", "End date cannot be earlier than the first date.");
    }
  }

  const normalizedTags = normalizeTags(input.tags);
  const inputDigest = buildInputDigest(args.actorUid, "create_schedule", {
    ...input,
    tags: normalizedTags,
  });
  const operationId = buildOperationId(args.actorUid, input.retryKey);
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const todayLocal = getTodayInTimeZone(input.timeZone, nowDate);
  const startsImmediately = input.firstDate <= todayLocal;

  const txOutcome = await runNotifyingTransaction(async (tx, notify) => {
    const operationRef = db.collection("operations").doc(operationId);
    const userRef = db.collection("users").doc(args.actorUid);
    const groupRef =
      input.scopeType === "group" && input.groupId ? db.collection("groups").doc(input.groupId) : null;

    const standaloneIds =
      input.scopeType === "standalone"
        ? collectScheduleParticipantIds({
            actorUid: args.actorUid,
            ...input,
          }).filter((id) => id !== args.actorUid)
        : [];

    const [operationSnap, userSnap, groupSnap, membersSnap, profSnaps, guestSnaps] = await Promise.all([
      tx.get(operationRef),
      tx.get(userRef),
      groupRef ? tx.get(groupRef) : Promise.resolve(null),
      groupRef ? tx.get(groupRef.collection("members")) : Promise.resolve(null),
      standaloneIds.length > 0
        ? Promise.all(standaloneIds.map((id) => tx.get(db.collection("profiles").doc(id))))
        : Promise.resolve([]),
      standaloneIds.length > 0
        ? Promise.all(standaloneIds.map((id) => tx.get(db.collection("guests").doc(id))))
        : Promise.resolve([]),
    ]);

    if (operationSnap.exists) {
      const opData = operationSnap.data() as Record<string, unknown>;
      if (opData.actorUid !== args.actorUid) {
        throw new HttpsError("permission-denied", "Operation key belongs to another account.");
      }
      if (opData.inputDigest !== inputDigest) {
        throw new HttpsError("already-exists", "Retry key was already used with different schedule input.");
      }
      return {
        result: createScheduleResultSchema.parse({
          ...(opData.result as Record<string, unknown>),
          replayed: true,
        }),
        notifications: [] as NotificationRecord[],
      };
    }

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before creating a recurring expense.");
    }
    const userData = userSnap.data() as Record<string, unknown>;
    assertAccountNotClosing(userData);
    const actorDisplayName = String(userData.displayName ?? "Member");

    const { peopleByPersonId, group, actorPersonId, scopeId, currency, computed, authorizedUids } =
      resolveScheduleParticipants({
        args,
        input,
        groupSnap,
        membersSnap,
        actorDisplayName,
        standaloneIds,
        profSnaps,
        guestSnaps,
        userData,
      });

    const scheduleRef = db.collection("recurringExpenses").doc();
    const sourceLabel = args.source.channel === "web" ? "Web" : args.source.clientName || "MCP";
    const actorName = peopleByPersonId.get(actorPersonId)?.displayName ?? actorDisplayName;

    let initialExpense = null;
    let notifications: NotificationRecord[] = [];
    let nextOccurrenceIndex = 0;
    let nextOccurrenceDate: string | null = input.firstDate;
    let nextRunAt: string | null = localDateToRunAtIso(input.firstDate, input.timeZone);
    let postedCount = 0;
    let status: "active" | "paused" | "ended" = "active";

    if (startsImmediately) {
      const expenseInput = buildExpenseInputFromSchedule(
        {
          scopeType: input.scopeType,
          groupId: group?.groupId ?? null,
          description: input.description,
          amountMinor: computed.totalMinor,
          currency,
          splitMethod: computed.splitMethod,
          payerId: input.payerId ?? null,
          contributions: input.contributions,
          participantIds: computed.participantIds,
          equalShareIds:
            computed.splitMethod === "equal" ? (computed.splitDetails.participantIds as string[]) : undefined,
          exactShares: input.exactShares,
          percentageShares: input.percentageShares,
          weightedShares: input.weightedShares,
          itemized: input.itemized,
          category: input.category,
          tags: normalizedTags,
        },
        input.firstDate,
        input.timeZone,
        `schedule_${scheduleRef.id}_0`,
      );

      const created = await createExpenseInTx({
        tx,
        actorUid: args.actorUid,
        input: expenseInput,
        source: args.source,
        nowMs: nowDate.getTime(),
      });
      initialExpense = created.result.expense;
      notifications = created.notifications;
      postedCount = 1;
      nextOccurrenceIndex = 1;

      const upcomingDate = computeOccurrenceDate(input.firstDate, input.frequency, 1);
      if (input.endDate && upcomingDate > input.endDate) {
        nextOccurrenceDate = null;
        nextRunAt = null;
        status = "ended";
      } else {
        nextOccurrenceDate = upcomingDate;
        nextRunAt = localDateToRunAtIso(upcomingDate, input.timeZone);
      }
    }

    const schedule = recurringExpenseSchema.parse({
      scheduleId: scheduleRef.id,
      scopeId,
      scopeType: input.scopeType,
      groupId: group?.groupId ?? null,
      groupName: group?.name ?? null,
      description: input.description,
      amountMinor: computed.totalMinor,
      currency,
      splitMethod: computed.splitMethod,
      payerId: input.payerId ?? null,
      contributions: input.contributions,
      participantIds: computed.participantIds,
      equalShareIds:
        computed.splitMethod === "equal" ? (computed.splitDetails.participantIds as string[]) : undefined,
      exactShares: input.exactShares,
      percentageShares: input.percentageShares,
      weightedShares: input.weightedShares,
      itemized: input.itemized,
      category: input.category,
      tags: normalizedTags,
      frequency: input.frequency,
      anchorDate: input.firstDate,
      timeZone: input.timeZone,
      endDate: input.endDate ?? null,
      nextOccurrenceIndex,
      nextOccurrenceDate,
      nextRunAt,
      postedCount,
      status,
      pausedReason: null,
      createdBy: args.actorUid,
      createdByName: actorName,
      authorizedUids,
      sourceChannel: args.source.channel,
      sourceLabel,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    // An immediate first posting already generated the expense notification.
    if (!initialExpense) {
      await notifyScheduleChange(notify, "created", schedule, args.actorUid, nowIso, peopleByPersonId.values());
    }

    const summaryText = initialExpense
      ? `Saved "${schedule.description}" and scheduled ${schedule.frequency} repeats${schedule.nextOccurrenceDate ? ` (next on ${schedule.nextOccurrenceDate})` : ""}.`
      : `Scheduled "${schedule.description}" (${schedule.frequency}) starting ${schedule.nextOccurrenceDate}.`;

    const result = createScheduleResultSchema.parse({
      operationId,
      replayed: false,
      schedule,
      initialExpense,
      summaryText,
    });

    const cleanSchedule = stripUndefinedDeep(schedule);
    const cleanResult = stripUndefinedDeep(result);
    tx.set(scheduleRef, cleanSchedule);
    tx.set(operationRef, {
      operationId,
      opKind: "create_schedule",
      actorUid: args.actorUid,
      retryKey: input.retryKey,
      inputDigest,
      status: "applied",
      targetType: "schedule",
      targetId: schedule.scheduleId,
      sourceChannel: args.source.channel,
      sourceLabel,
      result: cleanResult,
      createdAt: nowIso,
    });

    return { result: cleanResult, notifications };
  });

  if (txOutcome.notifications.length > 0) {
    await dispatchWebPushNotifications(txOutcome.notifications);
  }
  return txOutcome.result;
}
