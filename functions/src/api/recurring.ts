import { randomUUID } from "node:crypto";
import { onCall } from "firebase-functions/v2/https";
import type { ExpenseSource } from "../ledger/operations";
import { requireVerifiedUser } from "../common/auth";
import { executeCreateSchedule } from "./recurringCreate";
import {
  executeDeleteSchedule,
  executeEndSchedule,
  executePauseSchedule,
  executeResumeSchedule,
  executeUpdateSchedule,
} from "./recurringManage";

import { buildExpenseInputFromSchedule } from "../common/recurringHelpers";

export { buildExpenseInputFromSchedule };
export { executeCreateSchedule } from "./recurringCreate";
export {
  executeUpdateSchedule,
  executePauseSchedule,
  executeResumeSchedule,
  executeEndSchedule,
  executeDeleteSchedule,
} from "./recurringManage";

const WEB_SOURCE: ExpenseSource = {
  channel: "web",
  clientName: "Web",
  grantId: null,
};

export const createSchedule = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeCreateSchedule({
      actorUid: actor.uid,
      rawInput: request.data,
      source: WEB_SOURCE,
    });
  },
);

export const updateSchedule = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeUpdateSchedule({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const pauseSchedule = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executePauseSchedule({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const resumeSchedule = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeResumeSchedule({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const endSchedule = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeEndSchedule({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const deleteSchedule = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeDeleteSchedule({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export function buildRetryKeyForOccurrence(
  scheduleId: string,
  occurrenceIndex: number,
  occurrenceDate: string,
): string {
  return `recurring_${scheduleId}_occ_${occurrenceIndex}_${occurrenceDate}`;
}

export function generateScheduleRetryKey(): string {
  return randomUUID();
}
