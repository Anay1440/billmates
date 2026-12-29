import {
  percentageOfSubtotal,
  computeEqualExpenseShares,
  computeExactExpenseShares,
  computeItemizedExpenseShares,
  computePercentageExpenseShares,
  computeWeightedExpenseShares,
  validateAndComputeLedgerDeltas,
  type ComputedLedgerDeltas,
  type LedgerContribution,
  type LedgerShare,
} from "@billmates/core";
import { type ExpenseParticipantShare, type SplitMethod } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { createHash } from "node:crypto";

export interface LedgerPerson {
  readonly personId: string;
  readonly uid: string | null;
  readonly displayName: string;
  readonly status: "active" | "former";
}

export function buildOperationId(actorUid: string, retryKey: string): string {
  const digest = createHash("sha256").update(`${actorUid}:${retryKey}`).digest("hex").slice(0, 32);
  return `op_${digest}`;
}

export function buildInputDigest(actorUid: string, opKind: string, canonical: unknown): string {
  return createHash("sha256").update(JSON.stringify({ actorUid, opKind, canonical })).digest("hex");
}

export function resolvePersonInMap(
  peopleByPersonId: ReadonlyMap<string, LedgerPerson>,
  peopleByUid: ReadonlyMap<string, LedgerPerson>,
  rawId: string,
): LedgerPerson | null {
  return peopleByPersonId.get(rawId) ?? peopleByUid.get(rawId) ?? null;
}

export function normalizeTags(tags: readonly string[] | undefined): string[] {
  if (!tags || tags.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const clean = tag.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export interface NormalizedExpenseComputation {
  readonly totalMinor: number;
  readonly splitMethod: SplitMethod;
  readonly participants: ExpenseParticipantShare[];
  readonly participantIds: string[];
  readonly deltas: ComputedLedgerDeltas;
  readonly splitDetails: Record<string, unknown>;
}

export interface ExpenseSplitSpec {
  readonly splitMethod: SplitMethod;
  readonly amountMinor?: number;
  readonly payerId?: string;
  readonly contributions?: ReadonlyArray<{ personId: string; paidMinor: number }>;
  readonly participantIds?: readonly string[];
  readonly exactShares?: ReadonlyArray<{ personId: string; shareMinor: number }>;
  readonly percentageShares?: ReadonlyArray<{ personId: string; percent: number }>;
  readonly weightedShares?: ReadonlyArray<{ personId: string; weight: number }>;
  readonly itemized?: {
    readonly items: ReadonlyArray<{
      readonly description?: string;
      readonly quantity?: number;
      readonly amountMinor: number;
      readonly participantIds: readonly string[];
    }>;
    readonly discountMinor?: number;
    readonly taxMinor?: number;
    readonly tipMinor?: number;
    readonly adjustmentRates?: Partial<Record<"tax" | "tip" | "discount", string>>;
    readonly adjustmentAllocations?: {
      readonly discount?: ReadonlyArray<{ personId: string; shareMinor: number }>;
      readonly tax?: ReadonlyArray<{ personId: string; shareMinor: number }>;
      readonly tip?: ReadonlyArray<{ personId: string; shareMinor: number }>;
    };
  };
}

export function computeExpenseFromSpec(args: {
  spec: ExpenseSplitSpec;
  defaultPayerPersonId: string;
  peopleByPersonId: ReadonlyMap<string, LedgerPerson>;
  peopleByUid: ReadonlyMap<string, LedgerPerson>;
  requireActiveStatus: boolean;
}): NormalizedExpenseComputation {
  const { spec, defaultPayerPersonId, peopleByPersonId, peopleByUid, requireActiveStatus } = args;

  const resolveRequired = (rawId: string, roleLabel: string): LedgerPerson => {
    const person = resolvePersonInMap(peopleByPersonId, peopleByUid, rawId);
    if (!person) {
      throw new HttpsError("invalid-argument", `Unknown ${roleLabel}: ${rawId}.`);
    }
    if (requireActiveStatus && person.status !== "active") {
      throw new HttpsError(
        "invalid-argument",
        `${person.displayName} is no longer an active member of this group.`,
      );
    }
    return person;
  };

  let shares: LedgerShare[];
  let totalMinor: number;
  let splitDetails: Record<string, unknown> = {};
  const orderedPeople = new Map<string, LedgerPerson>();

  const touchPerson = (person: LedgerPerson) => {
    if (!orderedPeople.has(person.personId)) {
      orderedPeople.set(person.personId, person);
    }
  };

  if (spec.splitMethod === "itemized") {
    if (!spec.itemized) {
      throw new HttpsError("invalid-argument", "Itemized bill details are required for an itemized split.");
    }
    const resolvedItems = spec.itemized.items.map((item) => ({
      ...(item.description !== undefined ? { description: item.description } : {}),
      amountMinor: item.amountMinor,
      ...(item.quantity ? { quantity: item.quantity } : {}),
      participantIds: item.participantIds.map((id) => {
        const p = resolveRequired(id, "participant");
        touchPerson(p);
        return p.personId;
      }),
    }));

    const resolveAdj = (list: ReadonlyArray<{ personId: string; shareMinor: number }> | undefined) =>
      list?.map((entry) => {
        const p = resolveRequired(entry.personId, "participant");
        touchPerson(p);
        return { personId: p.personId, shareMinor: entry.shareMinor };
      });

    try {
      const subtotal = resolvedItems.reduce((sum, row) => sum + row.amountMinor, 0);
      for (const kind of ["tax", "discount", "tip"] as const) {
        const rate = spec.itemized.adjustmentRates?.[kind];
        if (
          rate !== undefined &&
          (!rate.endsWith("%") ||
            percentageOfSubtotal(rate, subtotal) !== (spec.itemized[`${kind}Minor`] ?? 0))
        )
          throw new Error("Adjustment rate does not match the subtotal.");
      }
      const computed = computeItemizedExpenseShares({
        items: resolvedItems,
        discountMinor: spec.itemized.discountMinor ?? 0,
        taxMinor: spec.itemized.taxMinor ?? 0,
        tipMinor: spec.itemized.tipMinor ?? 0,
        participantOrder: Array.from(orderedPeople.keys()),
        adjustmentAllocations: spec.itemized.adjustmentAllocations
          ? {
              discount: resolveAdj(spec.itemized.adjustmentAllocations.discount),
              tax: resolveAdj(spec.itemized.adjustmentAllocations.tax),
              tip: resolveAdj(spec.itemized.adjustmentAllocations.tip),
            }
          : undefined,
      });
      if (spec.amountMinor !== undefined && spec.amountMinor !== computed.totalMinor) {
        throw new HttpsError(
          "invalid-argument",
          `Itemized total (${computed.totalMinor}) does not match provided amount (${spec.amountMinor}).`,
        );
      }
      totalMinor = computed.totalMinor;
      shares = [...computed.shares];
      splitDetails = {
        items: resolvedItems,
        discountMinor: spec.itemized.discountMinor ?? 0,
        taxMinor: spec.itemized.taxMinor ?? 0,
        tipMinor: spec.itemized.tipMinor ?? 0,
        subtotals: computed.subtotals,
        ...(spec.itemized.adjustmentRates ? { adjustmentRates: spec.itemized.adjustmentRates } : {}),
      };
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError(
        "invalid-argument",
        err instanceof Error ? err.message : "Invalid itemized split.",
      );
    }
  } else {
    if (spec.amountMinor === undefined || spec.amountMinor < 1) {
      throw new HttpsError("invalid-argument", "Amount must be a positive integer in minor units.");
    }
    totalMinor = spec.amountMinor;

    try {
      if (spec.splitMethod === "equal") {
        const rawIds = spec.participantIds ?? [];
        if (rawIds.length === 0) {
          throw new HttpsError("invalid-argument", "Select at least one participant.");
        }
        const resolvedIds: string[] = [];
        const seen = new Set<string>();
        for (const rawId of rawIds) {
          const p = resolveRequired(rawId, "participant");
          if (seen.has(p.personId)) {
            throw new HttpsError("invalid-argument", "Duplicate participant selected.");
          }
          seen.add(p.personId);
          touchPerson(p);
          resolvedIds.push(p.personId);
        }
        shares = computeEqualExpenseShares(totalMinor, resolvedIds);
        splitDetails = { participantIds: resolvedIds };
      } else if (spec.splitMethod === "exact") {
        const rawEntries = spec.exactShares ?? [];
        const resolved = rawEntries.map((entry) => {
          const p = resolveRequired(entry.personId, "participant");
          touchPerson(p);
          return { personId: p.personId, shareMinor: entry.shareMinor };
        });
        shares = computeExactExpenseShares(totalMinor, resolved);
        splitDetails = { exactShares: resolved };
      } else if (spec.splitMethod === "percentage") {
        const rawEntries = spec.percentageShares ?? [];
        const resolved = rawEntries.map((entry) => {
          const p = resolveRequired(entry.personId, "participant");
          touchPerson(p);
          return { personId: p.personId, percent: entry.percent };
        });
        shares = computePercentageExpenseShares(totalMinor, resolved);
        splitDetails = { percentageShares: resolved };
      } else {
        const rawEntries = spec.weightedShares ?? [];
        const resolved = rawEntries.map((entry) => {
          const p = resolveRequired(entry.personId, "participant");
          touchPerson(p);
          return { personId: p.personId, weight: entry.weight };
        });
        shares = computeWeightedExpenseShares(totalMinor, resolved);
        splitDetails = { weightedShares: resolved };
      }
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("invalid-argument", err instanceof Error ? err.message : "Invalid split details.");
    }
  }

  let contributions: LedgerContribution[];
  if (spec.contributions && spec.contributions.length > 0) {
    const merged = new Map<string, number>();
    const order: string[] = [];
    for (const c of spec.contributions) {
      const p = resolveRequired(c.personId, "payer");
      touchPerson(p);
      if (merged.has(p.personId)) {
        throw new HttpsError("invalid-argument", `Duplicate payer in contributions: ${p.displayName}.`);
      }
      merged.set(p.personId, c.paidMinor);
      order.push(p.personId);
    }
    contributions = order.map((personId) => ({
      personId,
      paidMinor: merged.get(personId)!,
    }));
  } else {
    const payer = resolveRequired(spec.payerId ?? defaultPayerPersonId, "payer");
    touchPerson(payer);
    contributions = [{ personId: payer.personId, paidMinor: totalMinor }];
  }

  let deltas: ComputedLedgerDeltas;
  try {
    deltas = validateAndComputeLedgerDeltas({
      totalMinor,
      contributions,
      shares,
    });
  } catch (err) {
    throw new HttpsError(
      "invalid-argument",
      err instanceof Error ? err.message : "Invalid contributions or shares.",
    );
  }

  const paidByPerson = new Map(contributions.map((c) => [c.personId, c.paidMinor]));
  const shareByPerson = new Map(shares.map((s) => [s.personId, s.shareMinor]));

  const participants: ExpenseParticipantShare[] = Array.from(orderedPeople.values()).map((person) => ({
    personId: person.personId,
    displayName: person.displayName,
    paidMinor: paidByPerson.get(person.personId) ?? 0,
    shareMinor: shareByPerson.get(person.personId) ?? 0,
  }));

  return {
    totalMinor,
    splitMethod: spec.splitMethod,
    participants,
    participantIds: participants.map((p) => p.personId),
    deltas,
    splitDetails,
  };
}
