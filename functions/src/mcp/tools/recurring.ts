import {
  currencyCodeSchema,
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
        "Modify future occurrences of a recurring expense schedule without changing previously posted expenses.",
      inputSchema: z.object({
        scheduleId: z.string().min(1),
        description: z.string().min(1).max(160).optional(),
        amountMinor: z.number().int().min(1).optional(),
        currency: currencyCodeSchema.optional(),
        frequency: recurrenceFrequencySchema.optional(),
        endDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        timeZone: z.string().min(1).max(80).optional(),
        category: z.string().min(1).max(40).optional(),
        tags: z.array(z.string().min(1).max(30)).max(10).optional(),
      }),
      annotations: { readOnlyHint: false },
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
      description: "Pause future runs of a recurring schedule while keeping previously posted expenses.",
      inputSchema: z.object({ scheduleId: z.string().min(1) }),
      annotations: { readOnlyHint: false },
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
      description: "Resume a paused recurring schedule at its next future date.",
      inputSchema: z.object({ scheduleId: z.string().min(1) }),
      annotations: { readOnlyHint: false },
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
      description: "Permanently end a recurring schedule while keeping previously posted expenses.",
      inputSchema: z.object({ scheduleId: z.string().min(1) }),
      annotations: { readOnlyHint: false },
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
