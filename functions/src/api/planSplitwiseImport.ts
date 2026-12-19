import { HttpsError } from "firebase-functions/v2/https";
import {
  buildSplitwisePreview,
  formatIsoDateOnly,
  getCurrencyDefinition,
  splitwiseShares,
  type CurrencyCode,
  type ProjectedBalanceInputRow,
} from "@billmates/core";
import type { GroupMember, GroupSummary, ImportJobRow, ImportPreviewRow } from "@billmates/schemas";
import { importJobRowSchema, type ImportIssue, type ImportPreviewInput } from "@billmates/schemas";
import { normalizeName, summarizePreview } from "../common/migrationHelpers";

export function planSplitwiseImport({
  args,
  members,
  existingKeys,
  importId,
  group,
  topIssues,
}: {
  args: { actorUid: string; input: ImportPreviewInput };
  members: GroupMember[];
  existingKeys: import("../common/migrationHelpers").ActiveGroupExistingMatch;
  importId: string;
  group: GroupSummary;
  topIssues: { code: string; message: string; severity: "error" | "warning" | "info" }[];
}) {
  const splitwise = buildSplitwisePreview({
    assumeSinglePayer: args.input.assumeSinglePayer,
    content: args.input.content,
    people: members.map((m) => ({
      personId: m.personId,
      displayName: m.displayName,
      username: m.username,
      status: m.status,
    })),
    columnMapping: args.input.columnMapping,
    participantMappings: args.input.participantMappings,
  });

  const error = splitwise.issues.find((issue) => issue.severity === "error");
  if (error) throw new HttpsError("invalid-argument", error.message);

  const pendingGuestsMap = new Map<string, string>();
  for (const col of splitwise.columns) {
    if (col.resolvedPersonId?.startsWith("pending_guest:") && col.resolvedDisplayName) {
      const clean = col.resolvedDisplayName.trim();
      pendingGuestsMap.set(normalizeName(clean), clean);
    }
  }

  const previewRows: ImportPreviewRow[] = [];
  const jobRows: ImportJobRow[] = [];
  const projectionInputs: ProjectedBalanceInputRow[] = [];

  for (const row of splitwise.rows) {
    const dateOnly = row.date ? (formatIsoDateOnly(row.date) ?? row.date) : "";
    const splitwiseKey =
      row.currency && row.amountMinor !== null
        ? `${row.sourceRowId}|${dateOnly}|${row.description.trim().toLowerCase()}|${row.currency}|${row.amountMinor}`
        : null;
    const alreadyImported =
      row.status === "ready" &&
      ((splitwiseKey && existingKeys.activeSplitwiseKeys.has(splitwiseKey)) ||
        existingKeys.activeSourceIds.has(row.sourceId));

    const issues: ImportIssue[] = row.issues.map((i) => ({ ...i }));
    let status = row.status;
    let duplicateCandidate = row.duplicateCandidate;
    if (alreadyImported) {
      status = "skipped";
      duplicateCandidate = true;
      issues.push({
        code: "already_imported",
        message: "This Splitwise row was already imported into this group and will be skipped.",
        severity: "info",
      });
    }

    const rowCurrency =
      row.currency && getCurrencyDefinition(row.currency) ? (row.currency as CurrencyCode) : null;

    const shares = row.kind === "expense" ? splitwiseShares(row) : [];
    const repayment =
      row.kind === "repayment"
        ? {
            fromPersonId: row.netAllocations.find((a) => a.netMinor > 0)!.personId,
            toPersonId: row.netAllocations.find((a) => a.netMinor < 0)!.personId,
            amountMinor: row.amountMinor!,
            currency: rowCurrency!,
            note: row.description,
            settlementDate: row.date!,
          }
        : null;
    if (status === "ready" && (shares.length || repayment)) {
      projectionInputs.push({
        status,
        kind: row.kind,
        currency: rowCurrency,
        amountMinor: row.amountMinor,
        participants: shares,
        repayment,
      });
    }

    previewRows.push({
      rowId: row.rowId,
      rowNumber: row.rowNumber,
      kind: row.kind,
      status,
      fingerprint: row.fingerprint,
      date: row.date,
      description: row.description,
      category: row.category,
      tags: row.tags,
      currency: rowCurrency,
      amountMinor: row.amountMinor,
      splitMethod: row.splitMethod,
      participants: row.netAllocations.map((a) => ({
        personId: a.personId,
        displayName: a.displayName,
        netMinor: a.netMinor,
      })),
      netAllocations: row.netAllocations.map((a) => ({
        personId: a.personId,
        displayName: a.displayName,
        netMinor: a.netMinor,
      })),
      duplicateCandidate,
      duplicateOfRowIds: row.duplicateOfRowIds,
      issues,
    });

    const isReadyImportedNet =
      status === "ready" && row.kind === "imported_net" && rowCurrency !== null && row.amountMinor !== null;

    if (isReadyImportedNet) {
      projectionInputs.push({
        status: "ready",
        kind: "imported_net",
        currency: rowCurrency,
        amountMinor: row.amountMinor,
        netAllocations: row.netAllocations.map((a) => ({
          personId: a.personId,
          displayName: a.displayName,
          netMinor: a.netMinor,
        })),
      });
    }

    jobRows.push(
      importJobRowSchema.parse({
        rowId: row.rowId,
        rowNumber: row.rowNumber,
        sourceId: row.sourceId,
        sourceRowId: row.sourceRowId,
        kind: row.kind,
        planStatus: status,
        status,
        fingerprint: row.fingerprint,
        date: row.date,
        description: row.description,
        category: row.category,
        tags: row.tags,
        currency: rowCurrency,
        amountMinor: row.amountMinor,
        splitMethod: shares.length ? "exact" : null,
        repayment,
        contributions: shares.filter((p) => p.paidMinor > 0),
        exactShares: shares,
        participants: isReadyImportedNet
          ? row.netAllocations.map((a) => ({
              personId: a.personId,
              displayName: a.displayName,
              paidMinor: 0,
              shareMinor: 0,
            }))
          : shares,
        participantIds: isReadyImportedNet ? row.netAllocations.map((a) => a.personId) : [],
        importedNet: isReadyImportedNet
          ? {
              source: "splitwise",
              sourceRowId: row.sourceRowId,
              importId,
              netAllocations: row.netAllocations.map((a) => ({
                personId: a.personId,
                displayName: a.displayName,
                netMinor: a.netMinor,
              })),
            }
          : undefined,
        duplicateCandidate,
        issues,
        resultId: null,
        processedAt: null,
      }),
    );
  }

  const preview = summarizePreview({
    format: "splitwise_csv",
    groupId: group.groupId,
    importId,
    columns: splitwise.columns.map((c) => ({
      rawHeader: c.rawHeader,
      suggestedRole: c.suggestedRole,
      resolution: c.resolution,
      resolvedPersonId: c.resolvedPersonId,
      resolvedDisplayName: c.resolvedDisplayName,
    })),
    detectedMapping: splitwise.mapping,
    unresolvedParticipants: splitwise.unresolvedParticipants,
    previewRows,
    projectionInputs,
    people: members.map((m) => ({
      personId: m.personId,
      displayName: m.displayName,
    })),
    issues: [...topIssues, ...splitwise.issues.map((i) => ({ ...i }))],
  });

  const pendingGuests = Array.from(pendingGuestsMap.entries()).map(([normalizedKey, displayName]) => ({
    normalizedKey,
    displayName,
  }));
  return {
    group,
    members,
    plan: { preview, jobRows, pendingGuests },
  };
}
