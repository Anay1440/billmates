import { importJobRowSchema } from "@billmates/schemas";
import type { ImportRowContext } from "./importRowContext";

export function planImportedNet({
  entry,
  rowIssues,
  fingerprint,
  duplicateOfRowIds,
  validCurrency,
  validAmount,
  resolver,
  previewRows,
  jobRows,
  projectionInputs,
  importId,
}: ImportRowContext) {
  const resolvedAllocs: Array<{
    personId: string;
    displayName: string;
    netMinor: number;
  }> = [];
  let unresolved = false;
  for (const alloc of entry.importedNetAllocations!) {
    const res = resolver.resolve(alloc.personId, alloc.displayName);
    if (!res.ok) {
      unresolved = true;
      rowIssues.push({
        code: "unresolved_participant",
        message: res.reason,
        severity: "warning",
      });
    } else {
      resolvedAllocs.push({
        personId: res.personId,
        displayName: res.displayName,
        netMinor: alloc.netMinor,
      });
    }
  }
  if (new Set(resolvedAllocs.map((a) => a.personId)).size !== resolvedAllocs.length) {
    unresolved = true;
    rowIssues.push({
      code: "duplicate_mapping",
      message: "Map each participant to a different member.",
      severity: "warning",
    });
  }
  const sum = resolvedAllocs.reduce((acc, a) => acc + a.netMinor, 0);
  if (unresolved || sum !== 0 || resolvedAllocs.length < 2) {
    if (!unresolved && sum !== 0) {
      rowIssues.push({
        code: "unbalanced_net_amounts",
        message: "Imported net allocations do not sum to zero.",
        severity: "warning",
      });
    }
    previewRows.push({
      rowId: entry.rowId,
      rowNumber: entry.rowNumber,
      kind: "held",
      status: "held",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: entry.category,
      tags: entry.tags,
      currency: validCurrency,
      amountMinor: validAmount,
      splitMethod: "imported_net",
      participants: [],
      netAllocations: resolvedAllocs,
      duplicateCandidate: duplicateOfRowIds.length > 0,
      duplicateOfRowIds,
      issues: rowIssues,
    });
    jobRows.push(
      importJobRowSchema.parse({
        rowId: entry.rowId,
        rowNumber: entry.rowNumber,
        sourceId: entry.sourceId,
        sourceRowId: entry.sourceRowId,
        kind: "held",
        planStatus: "held",
        status: "held",
        fingerprint,
        date: entry.date,
        description: entry.description,
        category: entry.category,
        tags: entry.tags,
        currency: validCurrency,
        amountMinor: validAmount,
        splitMethod: null,
        duplicateCandidate: duplicateOfRowIds.length > 0,
        issues: rowIssues,
        resultId: null,
        processedAt: null,
      }),
    );
    return;
  }

  projectionInputs.push({
    status: "ready",
    kind: "imported_net",
    currency: validCurrency,
    amountMinor: validAmount,
    netAllocations: resolvedAllocs,
  });
  previewRows.push({
    rowId: entry.rowId,
    rowNumber: entry.rowNumber,
    kind: "imported_net",
    status: "ready",
    fingerprint,
    date: entry.date,
    description: entry.description,
    category: entry.category,
    tags: entry.tags,
    currency: validCurrency,
    amountMinor: validAmount,
    splitMethod: "imported_net",
    participants: resolvedAllocs,
    netAllocations: resolvedAllocs,
    duplicateCandidate: duplicateOfRowIds.length > 0,
    duplicateOfRowIds,
    issues: rowIssues,
  });
  jobRows.push(
    importJobRowSchema.parse({
      rowId: entry.rowId,
      rowNumber: entry.rowNumber,
      sourceId: entry.sourceId,
      sourceRowId: entry.sourceRowId,
      kind: "imported_net",
      planStatus: "ready",
      status: "ready",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: entry.category,
      tags: entry.tags,
      currency: validCurrency,
      amountMinor: validAmount,
      splitMethod: null,
      participants: resolvedAllocs.map((a) => ({
        personId: a.personId,
        displayName: a.displayName,
        paidMinor: 0,
        shareMinor: 0,
      })),
      participantIds: resolvedAllocs.map((a) => a.personId),
      importedNet: {
        source: "billmates",
        sourceRowId: entry.sourceRowId,
        importId,
        netAllocations: resolvedAllocs,
      },
      duplicateCandidate: duplicateOfRowIds.length > 0,
      issues: rowIssues,
      resultId: null,
      processedAt: null,
    }),
  );
  return;
}
