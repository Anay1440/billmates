import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { db } from "../../admin";
import { loadAuthorizedGroup, loadStandaloneContacts, type NamedEntity } from "../../common/mcpHelpers";
import { errResult, type McpToolContext } from "../../common/mcpTools";
import type { expenseToolInput } from "./expenseInput";
import { resolveExpenseSplit } from "./resolveExpenseSplit";

// Both one-off and recurring entries use the same defaults and name resolution.
export async function prepareExpense(grant: McpToolContext["grant"], args: z.infer<typeof expenseToolInput>) {
  let groupId: string | undefined;
  let currency: string | undefined = args.currency;
  let peoplePool: NamedEntity[] = [];
  if (args.scopeType === "group") {
    const resolved = await loadAuthorizedGroup(grant, args);
    if (!resolved.ok) return errResult(resolved.message);
    if (!resolved.isActiveMember)
      return errResult("Only active group members can create expenses or schedules.");
    groupId = resolved.group.groupId;
    currency ??= resolved.group.defaultCurrency;
    peoplePool = resolved.activeMembers;
  } else if (args.scopeType === "standalone") {
    peoplePool = (await loadStandaloneContacts(grant.uid)).people;
  }

  if (!currency) {
    const user = await db.collection("users").doc(grant.uid).get();
    currency = user.data()?.defaultCurrency;
    if (!currency) return errResult("Specify a currency.");
  }

  const split = resolveExpenseSplit({ grant, peoplePool, args, effectiveCurrency: currency });
  if (!("ok" in split)) return split;
  return {
    input: {
      scopeType: args.scopeType,
      groupId,
      description: args.description,
      amountMinor: split.amountMinor ?? undefined,
      currency,
      splitMethod: args.splitMethod,
      payerId: split.payerId,
      contributions: split.contributions,
      participantIds: split.participantIds,
      exactShares: split.exactShares,
      percentageShares: split.percentageShares,
      weightedShares: split.weightedShares,
      itemized: split.itemized,
      category: args.category,
      tags: args.tags,
      retryKey: args.retryKey ?? randomUUID(),
    },
  };
}
