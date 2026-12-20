import type { RecurringExpenseRecord } from "@billmates/schemas";
import type { LedgerPerson } from "./helpers";
import type { Notify } from "./notify";

type ScheduleAction =
  "created" | "edited" | "paused" | "resumed" | "ended" | "deleted";

export async function notifyScheduleChange(
  notify: Notify,
  action: ScheduleAction,
  schedule: RecurringExpenseRecord,
  actorUid: string,
  nowIso: string,
  members: Iterable<LedgerPerson>,
) {
  if (schedule.scopeType === "personal") return;
  // Group read access extends beyond this split. Match person IDs first,
  // then resolve the current account, including any claimed guest.
  const participants = new Set(schedule.participantIds);
  const recipientUids =
    schedule.scopeType === "group"
      ? Array.from(members).flatMap((m) =>
          m.status === "active" && m.uid && participants.has(m.personId)
            ? [m.uid]
            : [],
        )
      : schedule.authorizedUids;
  await notify({
    actorUid,
    recipientUids,
    kind: `recurring_${action}`,
    title: `Recurring expense ${action}`,
    body: `“${schedule.description}” was ${action}${schedule.groupName ? " in " + schedule.groupName : ""}.`,
    scopeId: schedule.groupId ?? `standalone_${actorUid}`,
    relatedId: schedule.scheduleId,
    nowIso,
  });
}
