import { formatIsoDateOnly, serializeBillMatesCsv, type BillMatesCsvRecord } from "@billmates/core";
import type {
  BillMatesExportExpense,
  BillMatesExportGroup,
  BillMatesExportSettlement,
} from "@billmates/schemas";
import { exportAccountDataResultSchema } from "@billmates/schemas";

export function exportLedgerCsv({
  expenses,
  settlements,
  baseName,
  exportGroups,
}: {
  expenses: BillMatesExportExpense[];
  settlements: BillMatesExportSettlement[];
  baseName: string;
  exportGroups: BillMatesExportGroup[];
}) {
  const csvRecords: BillMatesCsvRecord[] = [
    ...expenses.map((e): BillMatesCsvRecord => {
      const details = (e.splitDetails ?? {}) as Record<string, unknown>;
      return {
        recordType: "expense",
        sourceId: e.sourceId,
        groupId: e.groupId ?? "",
        groupName: e.groupName ?? "",
        date: formatIsoDateOnly(e.expenseDate) ?? e.expenseDate,
        description: e.description,
        category: e.category,
        tags: e.tags,
        currency: e.currency,
        totalMinor: e.totalMinor,
        splitMethod: e.splitMethod,
        participants: e.participants,
        contributions: e.participants
          .filter((p) => p.paidMinor > 0)
          .map((p) => ({ personId: p.personId, paidMinor: p.paidMinor })),
        exactShares: e.participants.map((p) => ({
          personId: p.personId,
          shareMinor: p.shareMinor,
        })),
        percentageShares: Array.isArray(details.percentageShares)
          ? (details.percentageShares as unknown[])
          : [],
        weightedShares: Array.isArray(details.weightedShares) ? (details.weightedShares as unknown[]) : [],
        itemized:
          e.splitMethod === "itemized" && Array.isArray(details.items)
            ? {
                items: details.items,
                discountMinor: details.discountMinor ?? 0,
                taxMinor: details.taxMinor ?? 0,
                tipMinor: details.tipMinor ?? 0,
                adjustmentAllocations: details.adjustmentAllocations,
              }
            : null,
        splitDetails: e.splitDetails ?? null,
        importedNet: e.importedNet ?? null,
        createdByName: e.createdByName,
        sourceLabel: e.sourceLabel,
        status: e.status,
      };
    }),
    ...settlements.map((s): BillMatesCsvRecord => ({
      recordType: "repayment",
      sourceId: s.sourceId,
      groupId: s.groupId ?? "",
      groupName: s.groupName ?? "",
      date: formatIsoDateOnly(s.settlementDate) ?? s.settlementDate,
      description: s.note ?? `Repayment ${s.fromName} to ${s.toName}`,
      category: "Repayment",
      tags: [],
      currency: s.currency,
      fromPersonId: s.fromPersonId,
      toPersonId: s.toPersonId,
      amountMinor: s.amountMinor,
      note: s.note,
      createdByName: s.createdByName,
      sourceLabel: s.sourceLabel,
      status: s.status,
    })),
  ];

  return exportAccountDataResultSchema.parse({
    format: "csv",
    fileName: `${baseName}.csv`,
    contentType: "text/csv;charset=utf-8",
    content: serializeBillMatesCsv(csvRecords),
    counts: {
      groups: exportGroups.length,
      expenses: expenses.length,
      settlements: settlements.length,
    },
  });
}
