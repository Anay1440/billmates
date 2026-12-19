import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  computeOccurrenceDate,
  localDateToRunAtIso,
} from "@billmates/core";
import {
  groupMemberSchema,
  groupSummarySchema,
  recurringExpenseSchema,
  type NotificationRecord,
} from "@billmates/schemas";
import { db } from "../admin";
import { logger } from "../common/logger";
import {
  buildExpenseInputFromSchedule,
  buildRetryKeyForOccurrence,
} from "../api/recurring";
import { createExpenseInTx, runLedgerTransaction } from "../ledger/operations";
import {
  dispatchWebPushNotifications,
  writeNotificationInTx,
} from "../triggers/notifications";

export interface RecurringJobRunSummary {
  readonly scannedSchedules: number;
  readonly postedOccurrences: number;
  readonly pausedSchedules: number;
}

/**
 * Process due recurring expense schedules in bounded batches.
 * Safe under concurrent runs and retries: each occurrence uses a deterministic
 * retry key and rechecks schedule state, group archive state, and active
 * participant membership inside a Firestore transaction.
 */
export async function runRecurringExpensesJob(
  now: Date = new Date(),
  maxSchedules = 25,
  maxOccurrencesPerSchedule = 6,
): Promise<RecurringJobRunSummary> {
  const nowIso = now.toISOString();
  const dueSnap = await db
    .collection("recurringExpenses")
    .where("status", "==", "active")
    .where("nextRunAt", "<=", nowIso)
    .orderBy("nextRunAt", "asc")
    .limit(maxSchedules)
    .get();

  let postedOccurrences = 0;
  let pausedSchedules = 0;
  const pendingPush: NotificationRecord[] = [];

  for (const schedDoc of dueSnap.docs) {
    for (let step = 0; step < maxOccurrencesPerSchedule; step += 1) {
      const outcome = await runLedgerTransaction(async (tx) => {
        const schedRef = db.collection("recurringExpenses").doc(schedDoc.id);
        const snap = await tx.get(schedRef);
        if (!snap.exists) {
          return { action: "stop" as const };
        }
        const parsed = recurringExpenseSchema.safeParse(snap.data());
        if (!parsed.success) {
          return { action: "stop" as const };
        }
        const sched = parsed.data;
        if (
          sched.status !== "active" ||
          !sched.nextRunAt ||
          !sched.nextOccurrenceDate ||
          sched.nextRunAt > nowIso
        ) {
          return { action: "stop" as const };
        }

        const creatorSnap = await tx.get(
          db.collection("users").doc(sched.createdBy),
        );
        const creatorData = creatorSnap.data() as
          | Record<string, unknown>
          | undefined;
        if (!creatorSnap.exists || creatorData?.accountStatus === "closing") {
          tx.update(schedRef, {
            status: "paused",
            pausedReason: "account_closing",
            nextRunAt: null,
            updatedAt: nowIso,
          });
          return { action: "paused" as const };
        }

        if (sched.scopeType === "group" && sched.groupId) {
          const groupRef = db.collection("groups").doc(sched.groupId);
          const [groupSnap, membersSnap] = await Promise.all([
            tx.get(groupRef),
            tx.get(groupRef.collection("members")),
          ]);
          if (!groupSnap.exists) {
            tx.update(schedRef, {
              status: "paused",
              pausedReason: "archived",
              nextRunAt: null,
              updatedAt: nowIso,
            });
            return { action: "paused" as const };
          }
          const group = groupSummarySchema.parse({
            ...groupSnap.data(),
            groupId: groupSnap.id,
          });
          if (group.archived) {
            tx.update(schedRef, {
              status: "paused",
              pausedReason: "archived",
              nextRunAt: null,
              updatedAt: nowIso,
            });
            return { action: "paused" as const };
          }

          const members = membersSnap.docs.map((d) =>
            groupMemberSchema.parse(d.data()),
          );
          const activeIds = new Set(
            members
              .filter((m) => m.status === "active")
              .map((m) => m.personId),
          );
          const requiredIds = new Set<string>(sched.participantIds);
          if (sched.payerId) requiredIds.add(sched.payerId);
          for (const c of sched.contributions ?? []) {
            requiredIds.add(c.personId);
          }

          const departedId = Array.from(requiredIds).find(
            (id) => !activeIds.has(id),
          );
          if (departedId || !activeIds.has(sched.createdBy)) {
            tx.update(schedRef, {
              status: "paused",
              pausedReason: "member_left",
              nextRunAt: null,
              updatedAt: nowIso,
            });
            const pausedNotif = writeNotificationInTx({
              tx,
              recipientUserData: creatorData,
              payload: {
                recipientUid: sched.createdBy,
                kind: "recurring_paused",
                title: "Recurring expense paused",
                body: `"${sched.description}" in ${group.name} was paused because a required participant left the group.`,
                scopeId: group.groupId,
                relatedId: sched.scheduleId,
                eventOccurredAt: nowIso,
              },
              nowIso,
            });
            return {
              action: "paused" as const,
              notifications: pausedNotif ? [pausedNotif] : [],
            };
          }
        }

        const occIndex = sched.nextOccurrenceIndex;
        const occDate = sched.nextOccurrenceDate;
        const retryKey = buildRetryKeyForOccurrence(
          sched.scheduleId,
          occIndex,
          occDate,
        );
        const expenseInput = buildExpenseInputFromSchedule(
          sched,
          occDate,
          sched.timeZone,
          retryKey,
        );

        const created = await createExpenseInTx({
          tx,
          actorUid: sched.createdBy,
          input: expenseInput,
          source: {
            channel: sched.sourceChannel,
            clientName: sched.sourceLabel,
            grantId: null,
          },
          nowMs: now.getTime(),
          skipRateLimit: true,
          notificationKind: "recurring_posted",
          extraEventAt: nowIso,
        });

        const nextIdx = occIndex + 1;
        const nextDate = computeOccurrenceDate(
          sched.anchorDate,
          sched.frequency,
          nextIdx,
        );
        const ended = Boolean(sched.endDate && nextDate > sched.endDate);
        const nextRunAt = ended
          ? null
          : localDateToRunAtIso(nextDate, sched.timeZone);

        tx.update(schedRef, {
          nextOccurrenceIndex: nextIdx,
          nextOccurrenceDate: ended ? null : nextDate,
          nextRunAt,
          postedCount: sched.postedCount + (created.result.replayed ? 0 : 1),
          status: ended ? "ended" : "active",
          updatedAt: nowIso,
        });

        return {
          action: "posted" as const,
          replayed: created.result.replayed,
          continueCatchup: Boolean(nextRunAt && nextRunAt <= nowIso),
          notifications: created.notifications,
        };
      });

      if (outcome.action === "stop") {
        break;
      }
      if ("notifications" in outcome && outcome.notifications) {
        pendingPush.push(...outcome.notifications);
      }
      if (outcome.action === "paused") {
        pausedSchedules += 1;
        break;
      }
      if (!outcome.replayed) {
        postedOccurrences += 1;
      }
      if (!outcome.continueCatchup) {
        break;
      }
    }
  }

  if (pendingPush.length > 0) {
    await dispatchWebPushNotifications(pendingPush);
  }

  const summary: RecurringJobRunSummary = {
    scannedSchedules: dueSnap.size,
    postedOccurrences,
    pausedSchedules,
  };
  logger.info("recurring.job_completed", summary);
  return summary;
}

export const processRecurringExpenses = onSchedule(
  {
    schedule: "every 60 minutes",
    region: "asia-south1",
  },
  async () => {
    logger.info("recurring.job_started");
    await runRecurringExpensesJob();
  },
);
