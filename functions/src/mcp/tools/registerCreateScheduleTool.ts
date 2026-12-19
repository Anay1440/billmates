import { currencyCodeSchema, recurrenceFrequencySchema, splitMethodSchema } from "@billmates/schemas";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../../admin";
import { executeCreateSchedule } from "../../api/recurring";
import {
  loadAuthorizedGroup,
  loadStandaloneContacts,
  resolvePersonReference,
  type NamedEntity,
} from "../../common/mcpHelpers";
import { errResult, parseAmountField, type McpToolContext } from "../../common/mcpTools";

export function registerCreateScheduleTool(ctx: McpToolContext) {
  const { server, grant, mcpSource } = ctx;
  server.registerTool(
    "create_schedule",
    {
      title: "Create recurring expense schedule",
      description:
        "Create a recurring expense schedule (daily, weekly, monthly, yearly). If firstDate is today, saves the first occurrence immediately and schedules future occurrences.",
      inputSchema: z.object({
        scopeType: z.enum(["group", "standalone", "personal"]).default("group"),
        groupId: z.string().optional(),
        groupName: z.string().optional(),
        description: z.string().min(1).max(160),
        amountMinor: z.number().int().min(1).optional(),
        amount: z.union([z.number().positive(), z.string().min(1)]).optional(),
        currency: currencyCodeSchema.optional(),
        splitMethod: splitMethodSchema.default("equal"),
        payerId: z.string().optional(),
        payerName: z.string().optional(),
        participantIds: z.array(z.string().min(1)).optional(),
        participantNames: z.array(z.string().min(1)).optional(),
        frequency: recurrenceFrequencySchema,
        firstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        timeZone: z.string().min(1).max(80).default("UTC"),
        category: z.string().min(1).max(40).default("General"),
        tags: z.array(z.string().min(1).max(30)).max(10).default([]),
        retryKey: z.string().min(1).max(128).optional(),
      }),
      annotations: { readOnlyHint: false },
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      if (grant.groupAccessMode === "selected" && args.scopeType !== "group") {
        return errResult("Group-restricted connections can only create schedules inside authorized groups.");
      }

      const userSnap = await db.collection("users").doc(grant.uid).get();
      const userCurrency = userSnap.data()?.defaultCurrency as string | undefined;
      let groupId: string | undefined;
      let groupCurrency: string | undefined;
      let peoplePool: NamedEntity[] = [];

      if (args.scopeType === "group") {
        const resolved = await loadAuthorizedGroup(grant, {
          groupId: args.groupId,
          groupName: args.groupName,
        });
        if (!resolved.ok) return errResult(resolved.message);
        if (!resolved.isActiveMember) {
          return errResult("Only active group members can create schedules.");
        }
        groupId = resolved.group.groupId;
        groupCurrency = resolved.group.defaultCurrency;
        peoplePool = resolved.activeMembers.map((m) => ({
          personId: m.personId,
          uid: m.uid,
          displayName: m.displayName,
          username: m.username,
        }));
      } else if (args.scopeType === "standalone") {
        const contacts = await loadStandaloneContacts(grant.uid);
        peoplePool = contacts.people;
      }

      const effectiveCurrency = args.currency ?? groupCurrency ?? userCurrency;
      if (!effectiveCurrency) {
        return errResult("Specify a currency.");
      }

      const amountMinor = parseAmountField(args.amountMinor, args.amount, effectiveCurrency);
      if (!amountMinor) {
        return errResult(`Provide a valid positive amount in ${effectiveCurrency}.`);
      }

      let payerId = args.payerId;
      if (!payerId && args.payerName) {
        const r = resolvePersonReference(args.payerName, grant.uid, peoplePool);
        if (!r.ok) return errResult(r.message);
        payerId = r.person.personId;
      }

      let participantIds = args.participantIds;
      if (!participantIds && args.participantNames) {
        participantIds = [];
        for (const name of args.participantNames) {
          const r = resolvePersonReference(name, grant.uid, peoplePool);
          if (!r.ok) return errResult(r.message);
          if (!participantIds.includes(r.person.personId)) {
            participantIds.push(r.person.personId);
          }
        }
      }
      if (args.scopeType === "group" && args.splitMethod === "equal" && !participantIds) {
        participantIds = peoplePool.map((p) => p.personId);
      }

      try {
        const res = await executeCreateSchedule({
          actorUid: grant.uid,
          rawInput: {
            scopeType: args.scopeType,
            groupId,
            description: args.description,
            amountMinor,
            currency: effectiveCurrency,
            splitMethod: args.splitMethod,
            payerId,
            participantIds,
            frequency: args.frequency,
            firstDate: args.firstDate,
            endDate: args.endDate,
            timeZone: args.timeZone,
            category: args.category,
            tags: args.tags,
            retryKey: args.retryKey ?? randomUUID(),
          },
          source: mcpSource,
        });
        return {
          content: [{ type: "text", text: res.summaryText }],
          structuredContent: res,
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not create schedule.");
      }
    },
  );
}
