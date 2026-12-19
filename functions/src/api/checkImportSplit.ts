import { HttpsError } from "firebase-functions/v2/https";
import { computeExpenseFromSpec } from "../common/expenseMath";
import type { NormalizedBillMatesEntry } from "./normalizeImportEntries";

// Exports contain both the final amounts and a recipe for reconstructing them.
// A payer can be outside the equal split, and older files can lack split details.
export function checkImportSplit(entry: NormalizedBillMatesEntry, amountMinor: number) {
  const { participants, contributions, exactShares } = entry;
  if (!participants.length) return "invalid";
  const byId = new Map(participants.map((p) => [p.personId, { ...p, uid: null, status: "active" as const }]));
  if (contributions.length) {
    const paid = new Map(contributions.map((p) => [p.personId, p.paidMinor]));
    if (
      paid.size !== contributions.length ||
      contributions.some((p) => !byId.has(p.personId)) ||
      participants.some((p) => p.paidMinor !== (paid.get(p.personId) ?? 0))
    )
      return "invalid";
  }
  if (exactShares.length) {
    const shares = new Map(exactShares.map((p) => [p.personId, p.shareMinor]));
    if (
      shares.size !== exactShares.length ||
      exactShares.some((p) => !byId.has(p.personId)) ||
      participants.some((p) => p.shareMinor !== (shares.get(p.personId) ?? 0))
    )
      return "invalid";
  }
  const splitMethod = entry.splitMethod;
  if (
    splitMethod !== "equal" &&
    splitMethod !== "percentage" &&
    splitMethod !== "shares" &&
    splitMethod !== "itemized"
  ) {
    return "exact";
  }
  try {
    const computed = computeExpenseFromSpec({
      spec: {
        splitMethod,
        amountMinor,
        participantIds: [...byId.keys()],
        contributions: participants.filter((p) => p.paidMinor > 0),
        percentageShares: entry.percentageShares,
        weightedShares: entry.weightedShares,
        itemized: entry.itemized,
      },
      peopleByPersonId: byId,
      peopleByUid: new Map(),
      defaultPayerPersonId: participants[0]!.personId,
      requireActiveStatus: true,
    });
    if (
      computed.participants.length === participants.length &&
      computed.participants.every((p) => p.shareMinor === byId.get(p.personId)?.shareMinor)
    )
      return splitMethod;
  } catch (error) {
    if (!(error instanceof HttpsError) || error.code !== "invalid-argument") throw error;
  }
  return "exact";
}
