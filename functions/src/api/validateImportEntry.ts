import { computeRowFingerprint, getCurrencyDefinition, type CurrencyCode } from "@billmates/core";
import type { ImportJobRow, ImportPreviewRow } from "@billmates/schemas";
import { importJobRowSchema, type ImportIssue } from "@billmates/schemas";
import type { NormalizedBillMatesEntry } from "./normalizeImportEntries";

export function validateImportEntry({
  entry,
  seenFingerprints,
  existingKeys,
  previewRows,
  jobRows,
}: {
  entry: NormalizedBillMatesEntry;
  seenFingerprints: Map<string, string>;
  existingKeys: import("../common/migrationHelpers").ActiveGroupExistingMatch;
  previewRows: ImportPreviewRow[];
  jobRows: ImportJobRow[];
}) {
  const rowIssues: ImportIssue[] = [];
  const fingerprint = computeRowFingerprint({
    recordType: entry.recordType,
    sourceId: entry.sourceId,
    date: entry.date,
    description: entry.description,
    currency: entry.currency,
    amountMinor: entry.amountMinor,
    splitMethod: entry.splitMethod,
  });
  const duplicateOfRowIds: string[] = [];
  const first = seenFingerprints.get(fingerprint);
  if (first) duplicateOfRowIds.push(first);
  else seenFingerprints.set(fingerprint, entry.rowId);

  const alreadyInGroup =
    existingKeys.activeExpenseIds.has(entry.sourceId) ||
    existingKeys.activeSettlementIds.has(entry.sourceId) ||
    existingKeys.activeSourceIds.has(entry.sourceId);

  if (entry.status === "deleted") {
    rowIssues.push({
      code: "deleted_record_skipped",
      message: "Deleted record in export is preserved in history and skipped on import.",
      severity: "info",
    });
    previewRows.push({
      rowId: entry.rowId,
      rowNumber: entry.rowNumber,
      kind: entry.recordType === "repayment" ? "repayment" : "expense",
      status: "skipped",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: entry.category,
      tags: entry.tags,
      currency: getCurrencyDefinition(entry.currency) ? (entry.currency as CurrencyCode) : null,
      amountMinor: entry.amountMinor,
      splitMethod: entry.splitMethod,
      participants: [],
      netAllocations: [],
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
        kind: entry.recordType === "repayment" ? "repayment" : "expense",
        planStatus: "skipped",
        status: "skipped",
        fingerprint,
        date: entry.date,
        description: entry.description,
        category: entry.category,
        tags: entry.tags,
        currency: getCurrencyDefinition(entry.currency) ? (entry.currency as CurrencyCode) : null,
        amountMinor: entry.amountMinor,
        splitMethod: null,
        duplicateCandidate: duplicateOfRowIds.length > 0,
        issues: rowIssues,
        resultId: null,
        processedAt: null,
      }),
    );
    return null;
  }

  if (alreadyInGroup) {
    rowIssues.push({
      code: "already_imported",
      message: "This record already exists in the group and will be skipped.",
      severity: "info",
    });
    previewRows.push({
      rowId: entry.rowId,
      rowNumber: entry.rowNumber,
      kind: entry.recordType === "repayment" ? "repayment" : "expense",
      status: "skipped",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: entry.category,
      tags: entry.tags,
      currency: getCurrencyDefinition(entry.currency) ? (entry.currency as CurrencyCode) : null,
      amountMinor: entry.amountMinor,
      splitMethod: entry.splitMethod,
      participants: [],
      netAllocations: [],
      duplicateCandidate: true,
      duplicateOfRowIds,
      issues: rowIssues,
    });
    jobRows.push(
      importJobRowSchema.parse({
        rowId: entry.rowId,
        rowNumber: entry.rowNumber,
        sourceId: entry.sourceId,
        sourceRowId: entry.sourceRowId,
        kind: entry.recordType === "repayment" ? "repayment" : "expense",
        planStatus: "skipped",
        status: "skipped",
        fingerprint,
        date: entry.date,
        description: entry.description,
        category: entry.category,
        tags: entry.tags,
        currency: getCurrencyDefinition(entry.currency) ? (entry.currency as CurrencyCode) : null,
        amountMinor: entry.amountMinor,
        splitMethod: null,
        duplicateCandidate: true,
        issues: rowIssues,
        resultId: null,
        processedAt: null,
      }),
    );
    return null;
  }

  const currencyDef = getCurrencyDefinition(entry.currency);
  if (!entry.date) {
    rowIssues.push({ code: "invalid_date", message: "A valid date is required.", severity: "error" });
  }
  if (!currencyDef) {
    rowIssues.push({
      code: "unsupported_currency",
      message: `Currency "${entry.currency}" is not supported.`,
      severity: "error",
    });
  }
  if (entry.amountMinor === null || entry.amountMinor < 1) {
    rowIssues.push({
      code: "invalid_amount",
      message: "Amount must be a positive integer in minor units.",
      severity: "error",
    });
  }

  if (rowIssues.some((i) => i.severity === "error")) {
    previewRows.push({
      rowId: entry.rowId,
      rowNumber: entry.rowNumber,
      kind: "invalid",
      status: "invalid",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: entry.category,
      tags: entry.tags,
      currency: currencyDef ? (entry.currency as CurrencyCode) : null,
      amountMinor: entry.amountMinor,
      splitMethod: entry.splitMethod,
      participants: [],
      netAllocations: [],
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
        kind: "invalid",
        planStatus: "invalid",
        status: "invalid",
        fingerprint,
        date: entry.date,
        description: entry.description,
        category: entry.category,
        tags: entry.tags,
        currency: currencyDef ? (entry.currency as CurrencyCode) : null,
        amountMinor: entry.amountMinor,
        splitMethod: null,
        duplicateCandidate: duplicateOfRowIds.length > 0,
        issues: rowIssues,
        resultId: null,
        processedAt: null,
      }),
    );
    return null;
  }
  return { fingerprint, duplicateOfRowIds, rowIssues };
}
