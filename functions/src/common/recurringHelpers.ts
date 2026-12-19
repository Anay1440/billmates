import { collectRawParticipantIds } from "./operationsShared";
export { stripUndefinedDeep } from "@billmates/core";
import { localDateToRunAtIso } from "@billmates/core";
import {
  createExpenseInputSchema,
  type CreateExpenseInput,
  type RecurringExpenseRecord,
} from "@billmates/schemas";

export function collectScheduleParticipantIds(
  input: Parameters<typeof collectRawParticipantIds>[0] & {
    actorUid: string;
    scopeType: "group" | "standalone" | "personal";
  },
): string[] {
  return input.scopeType === "personal" ? [input.actorUid] : collectRawParticipantIds(input);
}

export function buildExpenseInputFromSchedule(
  sched: Pick<
    RecurringExpenseRecord,
    | "scopeType"
    | "groupId"
    | "description"
    | "amountMinor"
    | "currency"
    | "splitMethod"
    | "payerId"
    | "contributions"
    | "participantIds"
    | "equalShareIds"
    | "exactShares"
    | "percentageShares"
    | "weightedShares"
    | "itemized"
    | "category"
    | "tags"
  >,
  occurrenceDate: string,
  timeZone: string,
  retryKey: string,
): CreateExpenseInput {
  return createExpenseInputSchema.parse({
    scopeType: sched.scopeType,
    groupId: sched.groupId ?? undefined,
    description: sched.description,
    amountMinor: sched.splitMethod === "itemized" ? undefined : sched.amountMinor,
    currency: sched.currency,
    splitMethod: sched.splitMethod,
    payerId: sched.payerId ?? undefined,
    contributions: sched.contributions,
    participantIds: sched.splitMethod === "equal" ? (sched.equalShareIds ?? sched.participantIds) : undefined,
    exactShares: sched.exactShares,
    percentageShares: sched.percentageShares,
    weightedShares: sched.weightedShares,
    itemized: sched.itemized,
    category: sched.category,
    tags: sched.tags,
    expenseDate: localDateToRunAtIso(occurrenceDate, timeZone),
    retryKey,
  });
}
