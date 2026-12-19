import { z } from "zod";
import { resolvePersonReference, type NamedEntity } from "../../common/mcpHelpers";
import { errResult, parseAmountField, type McpToolContext } from "../../common/mcpTools";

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
    const items = [];
    for (const it of args.itemized.items) {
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
    itemized = {
      items,
      discountMinor: args.itemized.discountMinor,
      taxMinor: args.itemized.taxMinor,
      tipMinor: args.itemized.tipMinor,
    };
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
