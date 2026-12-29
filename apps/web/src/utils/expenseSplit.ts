import {
  computeEqualExpenseShares,
  computeExactExpenseShares,
  computeItemizedExpenseShares,
  computePercentageExpenseShares,
  computeWeightedExpenseShares,
  formatMinorUnits,
  parseDecimalToMinorUnits,
  parseNonNegativeDecimalToMinorUnits,
  validateAndComputeLedgerDeltas,
  type CurrencyCode,
  type LedgerShare,
} from "@billmates/core";
import {
  createExpenseInputSchema,
  type CreateExpenseInput,
  type ScopeType,
  type SplitMethod,
} from "@billmates/schemas";

type Values = Record<string, string>;
interface SplitDraft {
  currency: CurrencyCode;
  amount: string;
  scopeType: ScopeType;
  accountUid: string;
  people: string[];
  selected: string[];
  splitMethod: SplitMethod;
  multiPayer: boolean;
  payerId: string;
  contributionsInput: Values;
  exactInput: Values;
  percentInput: Values;
  weightInput: Values;
  adjustmentRates?: Partial<Record<"tax" | "tip" | "discount", string>>;
  items: { quantity?: string; amount: string; description: string; participantIds: string[] }[];
  discountInput: string;
  taxInput: string;
  tipInput: string;
}

type SplitPayload = Pick<
  CreateExpenseInput,
  | "splitMethod"
  | "participantIds"
  | "payerId"
  | "contributions"
  | "exactShares"
  | "percentageShares"
  | "weightedShares"
  | "itemized"
>;
type Result =
  | {
      ok: true;
      totalMinor: number;
      shares: readonly LedgerShare[];
      payload: SplitPayload;
    }
  | { ok: false; message: string };

function decimal(input: string, label: string) {
  const raw = input.trim();
  if (raw && !/^(?:\d+\.?\d*|\.\d+)$/.test(raw)) throw new Error("Enter a valid " + label + ".");
  return Number(raw);
}

// Preview, online commands and offline drafts all use the same parsed values.
function draftHelpers(currency: CurrencyCode) {
  const money = (raw: string, label: string) => {
    const value = parseNonNegativeDecimalToMinorUnits(raw, currency);
    if (value === null) throw new Error("Enter a valid non-negative " + label + " in " + currency + ".");
    return value;
  };
  function checkSum(label: string, sum: number, total: number) {
    if (sum === total) return;
    if (!Number.isSafeInteger(sum)) throw new Error(label + " exceed the supported amount.");
    const difference = formatMinorUnits(Math.abs(total - sum), currency);
    throw new Error(
      label +
        " total " +
        formatMinorUnits(sum, currency) +
        " of " +
        formatMinorUnits(total, currency) +
        ". " +
        difference +
        (sum < total ? " remaining." : " over."),
    );
  }
  return { money, checkSum };
}

function previewAllocation(d: SplitDraft): Result {
  const { currency, selected, people } = d;
  const method = d.scopeType === "personal" ? "equal" : d.splitMethod;
  const payload: SplitPayload = { splitMethod: method };
  const { money, checkSum } = draftHelpers(currency);
  try {
    let totalMinor: number;
    let shares: readonly LedgerShare[];
    if (method === "itemized") {
      if (!d.items.length) throw new Error("Add at least one item.");
      const items = d.items.map((item, index) => {
        if (!item.participantIds.length)
          throw new Error("Assign item " + (index + 1) + " to at least one person.");
        if (item.participantIds.some((id) => !people.includes(id)))
          throw new Error("Remove unavailable participants from item " + (index + 1) + ".");
        return {
          ...(item.quantity && item.quantity !== "1" ? { quantity: Number(item.quantity) } : {}),
          description: item.description.trim() || undefined,
          amountMinor: money(item.amount, "amount for item " + (index + 1)),
          participantIds: item.participantIds,
        };
      });
      payload.itemized = {
        ...(d.adjustmentRates && Object.keys(d.adjustmentRates).length
          ? { adjustmentRates: d.adjustmentRates }
          : {}),
        items,
        discountMinor: money(d.discountInput || "0", "discount"),
        taxMinor: money(d.taxInput || "0", "tax"),
        tipMinor: money(d.tipInput || "0", "tip"),
      };
      const computed = computeItemizedExpenseShares(payload.itemized);
      totalMinor = computed.totalMinor;
      shares = computed.shares;
    } else {
      const amount = parseDecimalToMinorUnits(d.amount, currency);
      if (amount === null) throw new Error("Enter a valid amount greater than zero in " + currency + ".");
      totalMinor = amount;
      const ids = d.scopeType === "personal" ? [d.accountUid] : method === "equal" ? selected : people;
      if (!ids.length) throw new Error("Select at least one participant.");
      if (method === "equal") {
        payload.participantIds = ids;
        shares = computeEqualExpenseShares(totalMinor, ids);
      } else if (method === "exact") {
        payload.exactShares = ids.map((personId) => ({
          personId,
          shareMinor: money(d.exactInput[personId]?.trim() || "0", "exact share"),
        }));
        payload.exactShares = payload.exactShares.filter((row) => row.shareMinor !== 0);
        checkSum(
          "Exact shares",
          payload.exactShares.reduce((sum, e) => sum + e.shareMinor, 0),
          totalMinor,
        );
        shares = computeExactExpenseShares(totalMinor, payload.exactShares);
      } else if (method === "percentage") {
        payload.percentageShares = ids.map((personId) => ({
          personId,
          percent: decimal(d.percentInput[personId] ?? "", "percentage"),
        }));
        payload.percentageShares = payload.percentageShares.filter((row) => row.percent !== 0);
        const scaled = payload.percentageShares.reduce(
          (sum, row) => sum + Math.round(row.percent * 10000),
          0,
        );
        if (
          scaled !== 1000000 &&
          Number.isSafeInteger(scaled) &&
          payload.percentageShares.every(
            (row) =>
              row.percent >= 0 &&
              row.percent <= 100 &&
              Math.round(row.percent * 10000) / 10000 === row.percent,
          )
        ) {
          throw new Error(
            scaled / 10000 +
              "% allocated · " +
              Math.abs(1000000 - scaled) / 10000 +
              (scaled < 1000000 ? "% remaining." : "% over."),
          );
        }
        shares = computePercentageExpenseShares(totalMinor, payload.percentageShares);
      } else {
        payload.weightedShares = ids
          .map((personId) => ({
            personId,
            weight: decimal(d.weightInput[personId] ?? "1", "share count"),
          }))
          .filter((row) => row.weight !== 0);
        if (!payload.weightedShares.length) throw new Error("Add at least one share.");
        if (
          payload.weightedShares.some(
            (row) => !Number.isFinite(row.weight) || row.weight < 0 || row.weight < 0.000001,
          )
        )
          throw new Error("Enter positive shares of at least 0.000001 or zero.");
        shares = computeWeightedExpenseShares(totalMinor, payload.weightedShares);
      }
    }
    if (!createExpenseInputSchema.shape.amountMinor.safeParse(totalMinor).success)
      throw new Error("Amount exceeds the supported maximum.");
    return { ok: true, totalMinor, shares, payload };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Check the split amounts.",
    };
  }
}

function previewPayments(d: SplitDraft, totalMinor: number) {
  const { people } = d;
  const { money, checkSum } = draftHelpers(d.currency);
  const payload: Pick<SplitPayload, "contributions" | "payerId"> = {};
  try {
    if (d.scopeType !== "personal" && d.multiPayer) {
      payload.contributions = people
        .map((personId) => ({
          personId,
          paidMinor: money(d.contributionsInput[personId]?.trim() || "0", "payment"),
        }))
        .filter((e) => e.paidMinor > 0);
      checkSum(
        "Payments",
        payload.contributions.reduce((sum, e) => sum + e.paidMinor, 0),
        totalMinor,
      );
    } else {
      payload.payerId = d.scopeType === "personal" ? d.accountUid : d.payerId;
      if (!people.includes(payload.payerId)) throw new Error("Choose an available payer.");
    }
    return { ok: true as const, payload };
  } catch (err) {
    return { ok: false as const, message: err instanceof Error ? err.message : "Check payments." };
  }
}

export function previewExpense(d: SplitDraft) {
  const allocation = previewAllocation(d);
  const paymentTotal = allocation.ok
    ? allocation.totalMinor
    : d.splitMethod === "itemized"
      ? null
      : parseDecimalToMinorUnits(d.amount, d.currency);
  const payments = paymentTotal ? previewPayments(d, paymentTotal) : null;
  const previewResult = allocation.ok && payments ? combineExpense(d, allocation, payments) : allocation;
  return { allocation, paymentTotal, payments, previewResult };
}

export function validateExpenseSplit(d: SplitDraft): Result {
  return previewExpense(d).previewResult;
}

function combineExpense(
  d: SplitDraft,
  allocation: Extract<Result, { ok: true }>,
  payments: ReturnType<typeof previewPayments>,
): Result {
  if (!payments.ok) return payments;
  const { totalMinor, shares } = allocation;
  const payload = { ...allocation.payload, ...payments.payload };
  try {
    const contributions = payload.contributions ?? [{ personId: payload.payerId!, paidMinor: totalMinor }];
    validateAndComputeLedgerDeltas({ totalMinor, contributions, shares });
    if (d.scopeType === "standalone") {
      const involved = new Set([...shares, ...contributions].map((e) => e.personId));
      if (!involved.has(d.accountUid) || involved.size < 2)
        throw new Error("Include yourself and at least one friend or guest.");
      if (involved.size > 2) {
        const payers = contributions.filter((c) => c.paidMinor > 0);
        if (payers.length !== 1 || payers[0]?.personId !== d.accountUid) {
          throw new Error("When splitting with multiple friends, you must be the payer.");
        }
      }
    }
    return { ok: true, totalMinor, shares, payload };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Check the split amounts.",
    };
  }
}
