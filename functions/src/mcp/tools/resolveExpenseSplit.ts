import { z } from "zod";
import {
  loadAuthorizedGroup,
  loadStandaloneContacts,
  resolvePersonReference,
  type NamedEntity,
} from "../../common/mcpHelpers";
import { errResult, parseAmountField, type McpToolContext } from "../../common/mcpTools";

export const itemizedToolInput = z.object({
  items: z.array(
    z.object({
      description: z.string().optional(),
      amountMinor: z.number().int().min(0).optional(),
      amount: z.union([z.number().min(0), z.string().min(1)]).optional(),
      participantIds: z.array(z.string()).optional(),
      participantNames: z.array(z.string()).optional(),
    }),
  ),
  discountMinor: z.number().int().min(0).default(0),
  taxMinor: z.number().int().min(0).default(0),
  tipMinor: z.number().int().min(0).default(0),
});

export function resolveItemizedInput({
  itemized,
  effectiveCurrency,
  resolveOne,
}: {
  itemized: z.infer<typeof itemizedToolInput>;
  effectiveCurrency: string;
  resolveOne: (
    id: string | undefined,
    name: string | undefined,
  ) => { ok: true; personId: string } | { ok: false; message: string };
}) {
  const items = [];
  for (const it of itemized.items) {
    const itemAmt = parseAmountField(it.amountMinor, it.amount, effectiveCurrency, true);
    if (itemAmt === null) return errResult("Invalid item amount.");
    const pids: string[] = [];
    for (const pid of it.participantIds ?? []) pids.push(pid);
    for (const pname of it.participantNames ?? []) {
      const r = resolveOne(undefined, pname);
      if (!r.ok) return errResult(r.message);
      if (!pids.includes(r.personId)) pids.push(r.personId);
    }
    items.push({
      description: it.description,
      amountMinor: itemAmt,
      participantIds: pids,
    });
  }
  return {
    ok: true as const,
    itemized: {
      items,
      discountMinor: itemized.discountMinor,
      taxMinor: itemized.taxMinor,
      tipMinor: itemized.tipMinor,
    },
  };
}

export async function resolveUpdateItemized({
  grant,
  expense,
  itemized,
  effectiveCurrency,
}: {
  grant: McpToolContext["grant"];
  expense: { scopeType: "group" | "standalone" | "personal"; groupId: string | null };
  itemized: z.infer<typeof itemizedToolInput>;
  effectiveCurrency: string;
}) {
  let peoplePool: NamedEntity[] = [];
  const needsNames = itemized.items.some((it) => (it.participantNames?.length ?? 0) > 0);
  if (needsNames) {
    if (expense.scopeType === "group" && expense.groupId) {
      const resolvedGroup = await loadAuthorizedGroup(grant, { groupId: expense.groupId });
      if (!resolvedGroup.ok) return errResult(resolvedGroup.message);
      peoplePool = resolvedGroup.activeMembers.map((m) => ({
        personId: m.personId,
        uid: m.uid,
        displayName: m.displayName,
        username: m.username,
      }));
    } else if (expense.scopeType === "standalone") {
      const contacts = await loadStandaloneContacts(grant.uid);
      peoplePool = contacts.people;
    }
  }
  return resolveItemizedInput({
    itemized,
    effectiveCurrency,
    resolveOne: (id, name) => {
      if (id) return { ok: true, personId: id };
      if (!name) return { ok: false, message: "Provide personId or name." };
      const res = resolvePersonReference(name, grant.uid, peoplePool);
      if (!res.ok) return res;
      return { ok: true, personId: res.person.personId };
    },
  });
}

export function resolveExpenseSplit({
  grant,
  peoplePool,
  args,
  effectiveCurrency,
}: {
  grant: McpToolContext["grant"];
  peoplePool: NamedEntity[];
  args: z.infer<typeof import("./expenseCreate").expenseToolInput>;
  effectiveCurrency: string;
}) {
  const resolveOne = (
    id: string | undefined,
    name: string | undefined,
  ): { ok: true; personId: string } | { ok: false; message: string } => {
    if (id) return { ok: true, personId: id };
    if (!name) return { ok: false, message: "Provide personId or name." };
    const res = resolvePersonReference(name, grant.uid, peoplePool);
    if (!res.ok) return res;
    return { ok: true, personId: res.person.personId };
  };

  const amountMinor = parseAmountField(args.amountMinor, args.amount, effectiveCurrency);
  if (args.splitMethod !== "itemized" && !amountMinor) {
    return errResult(`Provide a valid positive amount in ${effectiveCurrency}.`);
  }

  let payerId = args.payerId;
  if (!payerId && args.payerName) {
    const r = resolveOne(undefined, args.payerName);
    if (!r.ok) return errResult(r.message);
    payerId = r.personId;
  }

  let contributions;
  if (args.contributions) {
    contributions = [];
    for (const c of args.contributions) {
      const r = resolveOne(c.personId, c.name);
      if (!r.ok) return errResult(r.message);
      const paid = parseAmountField(c.paidMinor, c.amount, effectiveCurrency, true);
      if (paid === null) return errResult("Invalid contribution amount.");
      contributions.push({ personId: r.personId, paidMinor: paid });
    }
  }

  let participantIds = args.participantIds;
  if (!participantIds && args.participantNames) {
    participantIds = [];
    for (const name of args.participantNames) {
      const r = resolveOne(undefined, name);
      if (!r.ok) return errResult(r.message);
      if (!participantIds.includes(r.personId)) {
        participantIds.push(r.personId);
      }
    }
  }
  if (args.scopeType === "group" && args.splitMethod === "equal" && !participantIds) {
    participantIds = peoplePool.map((p) => p.personId);
  }

  let exactShares;
  if (args.exactShares) {
    exactShares = [];
    for (const s of args.exactShares) {
      const r = resolveOne(s.personId, s.name);
      if (!r.ok) return errResult(r.message);
      const val = parseAmountField(s.shareMinor, s.amount, effectiveCurrency, true);
      if (val === null) return errResult("Invalid exact share amount.");
      exactShares.push({ personId: r.personId, shareMinor: val });
    }
  }

  let percentageShares;
  if (args.percentageShares) {
    percentageShares = [];
    for (const s of args.percentageShares) {
      const r = resolveOne(s.personId, s.name);
      if (!r.ok) return errResult(r.message);
      percentageShares.push({ personId: r.personId, percent: s.percent });
    }
  }

  let weightedShares;
  if (args.weightedShares) {
    weightedShares = [];
    for (const s of args.weightedShares) {
      const r = resolveOne(s.personId, s.name);
      if (!r.ok) return errResult(r.message);
      weightedShares.push({ personId: r.personId, weight: s.weight });
    }
  }

  let itemized;
  if (args.itemized) {
    const resolvedItemized = resolveItemizedInput({
      itemized: args.itemized,
      effectiveCurrency,
      resolveOne,
    });
    if (!("ok" in resolvedItemized)) return resolvedItemized;
    itemized = resolvedItemized.itemized;
  }

  return {
    ok: true as const,
    amountMinor,
    payerId,
    contributions,
    participantIds,
    exactShares,
    percentageShares,
    weightedShares,
    itemized,
  };
}
