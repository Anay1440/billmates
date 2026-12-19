import { importJobRowSchema } from "@billmates/schemas";
import type { ImportRowContext } from "./importRowContext";

export function planRepayment({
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
}: ImportRowContext) {
  const fromRes = entry.fromPersonId
    ? resolver.resolve(entry.fromPersonId)
    : { ok: false as const, reason: "Missing repayment sender." };
  const toRes = entry.toPersonId
    ? resolver.resolve(entry.toPersonId)
    : { ok: false as const, reason: "Missing repayment recipient." };
  if (!fromRes.ok || !toRes.ok || fromRes.personId === toRes.personId) {
    if (fromRes.ok && toRes.ok)
      rowIssues.push({
        code: "duplicate_mapping",
        message: "Map each participant to a different member.",
        severity: "warning",
      });
    if (!fromRes.ok) {
      rowIssues.push({
        code: "unresolved_participant",
        message: fromRes.reason,
        severity: "warning",
      });
    }
    if (!toRes.ok) {
      rowIssues.push({
        code: "unresolved_participant",
        message: toRes.reason,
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
      category: "Repayment",
      tags: [],
      currency: validCurrency,
      amountMinor: validAmount,
      splitMethod: null,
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
        kind: "held",
        planStatus: "held",
        status: "held",
        fingerprint,
        date: entry.date,
        description: entry.description,
        category: "Repayment",
        tags: [],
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

  const repaymentParticipants = [
    {
      personId: fromRes.personId,
      displayName: fromRes.displayName,
      netMinor: validAmount,
    },
    {
      personId: toRes.personId,
      displayName: toRes.displayName,
      netMinor: -validAmount,
    },
  ];
  projectionInputs.push({
    status: "ready",
    kind: "repayment",
    currency: validCurrency,
    amountMinor: validAmount,
    repayment: {
      fromPersonId: fromRes.personId,
      toPersonId: toRes.personId,
      amountMinor: validAmount,
    },
  });
  previewRows.push({
    rowId: entry.rowId,
    rowNumber: entry.rowNumber,
    kind: "repayment",
    status: "ready",
    fingerprint,
    date: entry.date,
    description: entry.description,
    category: "Repayment",
    tags: [],
    currency: validCurrency,
    amountMinor: validAmount,
    splitMethod: null,
    participants: repaymentParticipants,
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
      kind: "repayment",
      planStatus: "ready",
      status: "ready",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: "Repayment",
      tags: [],
      currency: validCurrency,
      amountMinor: validAmount,
      splitMethod: null,
      repayment: {
        fromPersonId: fromRes.personId,
        toPersonId: toRes.personId,
        amountMinor: validAmount,
        currency: validCurrency,
        note: entry.note ?? null,
        settlementDate: entry.date ?? new Date().toISOString().slice(0, 10),
      },
      duplicateCandidate: duplicateOfRowIds.length > 0,
      issues: rowIssues,
      resultId: null,
      processedAt: null,
    }),
  );
  return;
}
