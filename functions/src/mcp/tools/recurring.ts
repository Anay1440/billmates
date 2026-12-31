import * as fields from "../../common/mcpFields";
import {
  recurrenceFrequencySchema,
  recurringExpenseSchema,
  type RecurringExpenseRecord,
} from "@billmates/schemas";
import { z } from "zod";
import { db } from "../../admin";
import {
  executeEndSchedule,
  executePauseSchedule,
  executeResumeSchedule,
  executeUpdateSchedule,
} from "../../api/recurring";
import { isGroupAllowed, loadAuthorizedGroup } from "../../common/mcpHelpers";
import { registerCreateScheduleTool } from "./registerCreateScheduleTool";
import { errResult, type McpToolContext } from "../../common/mcpTools";

export function registerRecurringTools(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin;
  void mcpSource;
  void onRateLimit;

  async function authorizeScheduleAccess(
    scheduleId: string,
  ): Promise<{ ok: true; schedule: RecurringExpenseRecord } | { ok: false; message: string }> {
    const snap = await db.collection("recurringExpenses").doc(scheduleId).get();
    if (!snap.exists) {
      return { ok: false, message: "Recurring schedule not found." };
    }
    const schedule = recurringExpenseSchema.parse(snap.data());
    if (schedule.scopeType === "group") {
      if (!schedule.groupId || !isGroupAllowed(grant, schedule.groupId)) {
        return {
          ok: false,
          message: "This connection is not authorized for that group.",
        };
      }
      const resolved = await loadAuthorizedGroup(grant, {
        groupId: schedule.groupId,
      });
      if (!resolved.ok) return { ok: false, message: resolved.message };
      if (!resolved.isActiveMember && !schedule.authorizedUids.includes(grant.uid)) {
        return { ok: false, message: "Access denied." };
      }
      return { ok: true, schedule };
    }
    if (grant.groupAccessMode === "selected") {
      return {
        ok: false,
        message: "Group-restricted connections cannot access personal or standalone schedules.",
      };
    }
    if (!schedule.authorizedUids.includes(grant.uid)) {
      return { ok: false, message: "Access denied." };
    }
    return { ok: true, schedule };
  }

  registerCreateScheduleTool(ctx);

  server.registerTool(
    "update_schedule",
    {
      title: "Update future occurrences of a recurring schedule",
      description:
        "Change future occurrences of an existing schedule. Send scheduleId and the changed fields. Set endDate to null to remove the cutoff. Posted expenses stay unchanged.",
      inputSchema: z.object({
        scheduleId: fields.scheduleId,
        ...fields.expenseChanges,
        frequency: recurrenceFrequencySchema.optional().describe("New interval anchored to the original first date."),
        endDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional().describe("Inclusive last local date (YYYY-MM-DD). Send null to clear."),
        timeZone: fields.timeZone.optional().describe("IANA time zone, e.g. Asia/Kolkata."),
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const auth = await authorizeScheduleAccess(args.scheduleId);
      if (!auth.ok) return errResult(auth.message);
      try {
        const schedule = await executeUpdateSchedule({
          actorUid: grant.uid,
          rawInput: args,
        });
        return {
          content: [
            {
              type: "text",
              text: `Updated future occurrences for "${schedule.description}" (${schedule.frequency}).`,
            },
          ],
          structuredContent: { schedule },
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not update schedule.");
      }
    },
  );

  server.registerTool(
    "pause_schedule",
    {
      title: "Pause a recurring schedule",
      description:
        "Temporarily stop future postings for a schedule from list_schedules. Already posted expenses stay unchanged.",
      inputSchema: z.object({ scheduleId: fields.scheduleId }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const auth = await authorizeScheduleAccess(args.scheduleId);
      if (!auth.ok) return errResult(auth.message);
      try {
        const schedule = await executePauseSchedule({
          actorUid: grant.uid,
          rawInput: args,
        });
        return {
          content: [{ type: "text", text: `Paused "${schedule.description}".` }],
          structuredContent: { schedule },
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not pause schedule.");
      }
    },
  );

  server.registerTool(
    "resume_schedule",
    {
      title: "Resume a paused recurring schedule",
      description:
        "Restart a paused schedule on its next future date. Missed occurrences are skipped.",
      inputSchema: z.object({ scheduleId: fields.scheduleId }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const auth = await authorizeScheduleAccess(args.scheduleId);
      if (!auth.ok) return errResult(auth.message);
      try {
        const schedule = await executeResumeSchedule({
          actorUid: grant.uid,
          rawInput: args,
        });
        return {
          content: [
            {
              type: "text",
              text: `Resumed "${schedule.description}"${schedule.nextOccurrenceDate ? ` (next ${schedule.nextOccurrenceDate})` : ""}.`,
            },
          ],
          structuredContent: { schedule },
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not resume schedule.");
      }
    },
  );

  server.registerTool(
    "end_schedule",
    {
      title: "End a recurring schedule",
      description:
        "Permanently stop future postings while keeping past expenses. Use pause_schedule for a temporary stop.",
      inputSchema: z.object({ scheduleId: fields.scheduleId }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const auth = await authorizeScheduleAccess(args.scheduleId);
      if (!auth.ok) return errResult(auth.message);
      try {
        const schedule = await executeEndSchedule({
          actorUid: grant.uid,
          rawInput: args,
        });
        return {
          content: [{ type: "text", text: `Ended "${schedule.description}".` }],
          structuredContent: { schedule },
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not end schedule.");
      }
    },
  );
}
