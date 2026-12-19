import { getCurrencyDefinition } from "../index";
import { type ImportIssueLike, type SplitwisePreviewRow } from "../common/splitwiseTypes";
import { formatMinorUnitsAsDecimal } from "../common/importValues";

export function classifySplitwiseRow({
  rowIssues,
  amountMinor,
  date,
  descriptionRaw,
  netAllocations,
  invalidNet,
  pushRow,
  currencyDef,
  currencyRaw,
  isAmbiguousRepayment,
  lowerCategory,
  args,
}: {
  rowIssues: ImportIssueLike[];
  amountMinor: number | null;
  date: string | null;
  descriptionRaw: string;
  netAllocations: { personId: string; displayName: string; netMinor: number; rawHeader: string }[];
  invalidNet: boolean;
  pushRow: (partial: Partial<SplitwisePreviewRow> & Pick<SplitwisePreviewRow, "kind" | "status">) => void;
  currencyDef: ReturnType<typeof getCurrencyDefinition>;
  currencyRaw: string;
  isAmbiguousRepayment: boolean;
  lowerCategory: string;
  args: Parameters<typeof import("./splitwisePreview").buildSplitwisePreview>[0];
}) {
  const headerResolutionIssues = rowIssues.some((i) => i.code === "unresolved_participant");
  const incomplete =
    amountMinor === null ||
    date === null ||
    !descriptionRaw.trim() ||
    netAllocations.length === 0 ||
    invalidNet;
  const netSum = netAllocations.reduce((sum, a) => sum + a.netMinor, 0);

  if (headerResolutionIssues || incomplete) {
    if (!headerResolutionIssues && netAllocations.length === 0) {
      rowIssues.push({
        code: "incomplete_net_amounts",
        message: "No person net amounts were found for this row. Payer and shares cannot be recovered.",
        severity: "warning",
      });
    }
    pushRow({
      kind: "held",
      status: "held",
      date,
      currency: currencyDef ? currencyRaw : null,
      amountMinor,
      splitMethod: "imported_net",
      netAllocations,
    });
    return;
  }

  if (netSum !== 0) {
    rowIssues.push({
      code: "unbalanced_net_amounts",
      message: `Net amounts sum to ${formatMinorUnitsAsDecimal(netSum, currencyRaw)} ${currencyRaw} instead of zero.`,
      severity: "warning",
    });
    pushRow({
      kind: "held",
      status: "held",
      date,
      currency: currencyDef ? currencyRaw : null,
      amountMinor,
      splitMethod: "imported_net",
      netAllocations,
    });
    return;
  }

  if (netAllocations.length < 2) {
    rowIssues.push({
      code: "incomplete_net_amounts",
      message: "At least two people with non-zero net amounts are required.",
      severity: "warning",
    });
    pushRow({
      kind: "held",
      status: "held",
      date,
      currency: currencyDef ? currencyRaw : null,
      amountMinor,
      splitMethod: "imported_net",
      netAllocations,
    });
    return;
  }

  const positives = netAllocations.filter((a) => a.netMinor > 0);
  const credit = positives[0]!;
  const details = {
    date,
    currency: currencyRaw,
    amountMinor,
    netAllocations,
  };
  if (new Set(netAllocations.map((a) => a.personId)).size !== netAllocations.length) {
    rowIssues.push({
      code: "duplicate_mapping",
      message: "Map each participant to a different member.",
      severity: "warning",
    });
    pushRow({ ...details, kind: "held", status: "held" });
    return;
  }
  if (positives.reduce((sum, a) => sum + a.netMinor, 0) > amountMinor!) {
    rowIssues.push({
      code: "net_exceeds_cost",
      message: "Total credits exceed the cost of this row.",
      severity: "warning",
    });
    pushRow({ ...details, kind: "held", status: "held" });
    return;
  }
  if (isAmbiguousRepayment) {
    const generalSettlement = lowerCategory === "general" && /\bsettlement\b/i.test(descriptionRaw);
    if (
      netAllocations.length === 2 &&
      credit.netMinor === amountMinor &&
      (generalSettlement || /^(payment|repayment|settlement)$/.test(lowerCategory))
    ) {
      const recipient = netAllocations.find((a) => a.netMinor < 0)!;
      rowIssues.push({
        code: "payment_direction",
        message: credit.displayName + " paid " + recipient.displayName,
        severity: "info",
      });
      pushRow({ ...details, kind: "repayment", status: "ready" });
    } else {
      rowIssues.push({
        code: "ambiguous_repayment",
        message: "Check the payment category, sender, recipient and amount.",
        severity: "warning",
      });
      pushRow({ ...details, kind: "held", status: "held" });
    }
    return;
  }
  if (
    args.assumeSinglePayer &&
    positives.length === 1 &&
    amountMinor !== null &&
    credit.netMinor <= amountMinor
  ) {
    rowIssues.push({
      code: "inferred_payer",
      message: "Assumed sole payer: " + credit.displayName + ". Shares calculated from net amounts.",
      severity: "info",
    });
    pushRow({
      ...details,
      kind: "expense",
      status: "ready",
      splitMethod: "exact",
    });
    return;
  }
  rowIssues.push({
    code: "imported_net_entry",
    message: "Payer and share details are unknown; this row will be saved as a labeled imported net entry.",
    severity: "info",
  });
  pushRow({
    kind: "imported_net",
    status: "ready",
    date,
    currency: currencyRaw,
    amountMinor,
    splitMethod: "imported_net",
    netAllocations,
  });
}
