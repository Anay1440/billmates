import * as fields from "../../common/mcpFields";
import { recurrenceFrequencySchema } from "@billmates/schemas";
import { z } from "zod";
import { executeCreateSchedule } from "../../api/recurring";
import { expenseToolInput } from "./expenseInput";
import { prepareExpense } from "./prepareExpense";
import { errResult, type McpToolContext } from "../../common/mcpTools";

export function registerCreateScheduleTool(ctx: McpToolContext) {
  const { server, grant, mcpSource } = ctx;
  server.registerTool(
    "create_schedule",
    {
      title: "Create recurring expense schedule",
      description:
        "Schedule a daily, weekly, monthly or yearly expense with the same split options as create_expense. If firstDate is today or earlier in timeZone, the first expense posts immediately. Check initialExpense before logging anything separately.",
      inputSchema: expenseToolInput.extend({
        frequency: recurrenceFrequencySchema.describe("How often the expense repeats from firstDate."),
        firstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("First local posting date (YYYY-MM-DD)."),
        endDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional().describe("Last allowed local posting date (YYYY-MM-DD), inclusive."),
        timeZone: fields.timeZone.default("UTC").describe("IANA time zone for local dates, e.g. Asia/Kolkata. Defaults to UTC."),
      }),
      annotations: fields.append,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      if (grant.groupAccessMode === "selected" && args.scopeType !== "group") {
        return errResult("Group-restricted connections can only create schedules inside authorized groups.");
      }

      const prepared = await prepareExpense(grant, args);
      if (!("input" in prepared)) return prepared;

      try {
        const res = await executeCreateSchedule({
          actorUid: grant.uid,
          rawInput: {
            ...prepared.input,
            frequency: args.frequency,
            firstDate: args.firstDate,
            endDate: args.endDate,
            timeZone: args.timeZone,
          },
          source: mcpSource,
        });
        return {
          content: [{ type: "text", text: `${res.summaryText}\nscheduleId=${res.schedule.scheduleId}` }],
          structuredContent: res,
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not create schedule.");
      }
    },
  );
}
