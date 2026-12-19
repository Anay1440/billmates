import { getCurrencyDefinition, SUPPORTED_CURRENCIES } from "../index";
import { classifySplitwiseRow } from "./classifySplitwiseRow";
import { resolveSplitwiseColumns } from "./resolveSplitwiseColumns";
import {
  type ImportIssueLike,
  type ImportPersonLike,
  type ParticipantMappingLike,
  type SplitwiseColumnMappingLike,
  type SplitwisePreviewResult,
  type SplitwisePreviewRow,
} from "../common/splitwiseTypes";
import { computeRowFingerprint, parseImportDate, parseSignedDecimalToMinorUnits } from "../common/importValues";

export function buildSplitwisePreview(args: {
  assumeSinglePayer?: boolean;
  content: string;
  people: readonly ImportPersonLike[];
  columnMapping?: Partial<SplitwiseColumnMappingLike>;
  participantMappings?: Readonly<Record<string, ParticipantMappingLike>>;
}): SplitwisePreviewResult {
  const { parsed, mapping, issues, headerIndex, resolvedByHeader, activeNetHeaders } =
    resolveSplitwiseColumns({ args });

  const usedUnresolvedHeaders = new Set<string>();
  const cellAt = (cells: readonly string[], header: string | undefined) => {
    if (!header) return "";
    const idx = headerIndex.get(header);
    return idx === undefined ? "" : (cells[idx] ?? "").trim();
  };

  const rows: SplitwisePreviewRow[] = [];
  const occurrences = new Map<string, number>();
  const fingerprintFirstRow = new Map<string, string>();

  for (const parsedRow of parsed.rows) {
    const rowNumber = parsedRow.rowNumber;
    const rowId = `row_${rowNumber}`;
    const sourceRowId = `splitwise:row:${rowNumber}`;
    const rowIssues: ImportIssueLike[] = [];
    const dateRaw = cellAt(parsedRow.cells, mapping.dateColumn);
    const descriptionRaw = cellAt(parsedRow.cells, mapping.descriptionColumn);
    const categoryRaw = cellAt(parsedRow.cells, mapping.categoryColumn);
    const costRaw = cellAt(parsedRow.cells, mapping.costColumn);
    const currencyRaw = cellAt(parsedRow.cells, mapping.currencyColumn).toUpperCase();
    const description = descriptionRaw || "(no description)";
    const category = categoryRaw || "General";

    const lowerDescription = descriptionRaw.toLowerCase();
    const lowerCategory = categoryRaw.toLowerCase();
    const summaryLabel = /^(?:(?:grand\s+)?total(?:\s+balance)?|summary):?$/;
    const isSummary =
      (!dateRaw && (summaryLabel.test(lowerDescription) || summaryLabel.test(lowerCategory))) ||
      (!costRaw && !categoryRaw && /^total\s+balance:?$/.test(lowerDescription));
    const isAmbiguousRepayment =
      /\b(payment|repayment|settlement|settled)\b/.test(lowerDescription) ||
      /\b(payment|repayment|settlement|settled)\b/.test(lowerCategory);

    const fingerprint = computeRowFingerprint({
      date: dateRaw,
      description: descriptionRaw.trim().toLowerCase(),
      category: category.toLowerCase(),
      cost: costRaw,
      currency: currencyRaw,
      cells: mapping.netColumns.map((header) => [header, cellAt(parsedRow.cells, header)]),
    });
    const duplicateOfRowIds: string[] = [];
    const occurrence = (occurrences.get(fingerprint) ?? 0) + 1;
    occurrences.set(fingerprint, occurrence);
    const sourceId = ["splitwise", fingerprint, occurrence].join(":");
    const firstRow = fingerprintFirstRow.get(fingerprint);
    if (firstRow && firstRow !== rowId) duplicateOfRowIds.push(firstRow);
    if (!firstRow) fingerprintFirstRow.set(fingerprint, rowId);

    const pushRow = (
      partial: Partial<SplitwisePreviewRow> & Pick<SplitwisePreviewRow, "kind" | "status">,
    ) => {
      rows.push({
        rowId,
        rowNumber,
        sourceId,
        sourceRowId,
        fingerprint,
        date: null,
        description,
        category,
        tags: [],
        currency: null,
        amountMinor: null,
        splitMethod: null,
        netAllocations: [],
        duplicateCandidate: duplicateOfRowIds.length > 0,
        duplicateOfRowIds,
        issues: rowIssues,
        ...partial,
      });
    };

    if (isSummary) {
      pushRow({
        kind: "summary",
        status: "skipped",
        description: descriptionRaw || "Total",
        issues: [
          ...rowIssues,
          {
            code: "summary_row",
            message: "Summary/total row excluded from imported expenses.",
            severity: "info",
          },
        ],
      });
      continue;
    }

    const currencyDef = currencyRaw ? getCurrencyDefinition(currencyRaw) : undefined;
    if (!currencyRaw) {
      rowIssues.push({
        code: "missing_currency",
        message: "Currency is required.",
        severity: "error",
      });
    } else if (!currencyDef) {
      rowIssues.push({
        code: "unsupported_currency",
        message: `Currency "${currencyRaw}" is not supported.`,
        severity: "error",
      });
    } else if (!SUPPORTED_CURRENCIES.some((c) => c.code === currencyRaw)) {
      rowIssues.push({
        code: "unsupported_currency",
        message: `Currency "${currencyRaw}" is not supported.`,
        severity: "error",
      });
    }

    let amountMinor: number | null = null;
    if (!costRaw) {
      rowIssues.push({
        code: "incomplete_cost",
        message: "Cost is missing.",
        severity: "warning",
      });
    } else if (currencyDef) {
      const parsedCost = parseSignedDecimalToMinorUnits(costRaw, currencyRaw);
      if (parsedCost === null || parsedCost <= 0) {
        rowIssues.push({
          code: "invalid_cost",
          message: `Cost "${costRaw}" is not a valid ${currencyRaw} amount.`,
          severity: "error",
        });
      } else {
        amountMinor = parsedCost;
      }
    }

    let date: string | null = null;
    if (!dateRaw) {
      rowIssues.push({
        code: "missing_date",
        message: "Date is missing.",
        severity: "warning",
      });
    } else {
      date = parseImportDate(dateRaw);
      if (!date) {
        rowIssues.push({
          code: "invalid_date",
          message: `Date "${dateRaw}" could not be parsed.`,
          severity: "warning",
        });
      }
    }

    if (!descriptionRaw.trim()) {
      rowIssues.push({
        code: "missing_description",
        message: "Description is missing.",
        severity: "warning",
      });
    }

    const netAllocations: Array<{
      personId: string;
      displayName: string;
      netMinor: number;
      rawHeader: string;
    }> = [];
    let invalidNet = false;
    for (const header of activeNetHeaders) {
      const rawCell = cellAt(parsedRow.cells, header);
      if (rawCell === "" || rawCell === "-" || rawCell === "—") continue;
      if (!currencyDef) continue;
      const parsedNet = parseSignedDecimalToMinorUnits(rawCell, currencyRaw);
      if (parsedNet === null) {
        invalidNet = true;
        rowIssues.push({
          code: "invalid_net_amount",
          message: `Net amount "${rawCell}" for ${header} is invalid for ${currencyRaw}.`,
          severity: "error",
        });
        continue;
      }
      if (parsedNet === 0) continue;
      const resolved = resolvedByHeader.get(header);
      if (!resolved || resolved.resolution !== "resolved" || !resolved.resolvedPersonId) {
        usedUnresolvedHeaders.add(header);
        rowIssues.push({
          code: "unresolved_participant",
          message: resolved?.reason ?? `Column "${header}" could not be matched to a group member.`,
          severity: "warning",
        });
        continue;
      }
      netAllocations.push({
        personId: resolved.resolvedPersonId,
        displayName: resolved.resolvedDisplayName ?? resolved.resolvedPersonId,
        netMinor: parsedNet,
        rawHeader: header,
      });
    }

    const hasError = rowIssues.some((i) => i.severity === "error");
    if (hasError) {
      pushRow({
        kind: "invalid",
        status: "invalid",
        date,
        currency: currencyDef ? currencyRaw : null,
        amountMinor,
        splitMethod: "imported_net",
        netAllocations,
      });
      continue;
    }

    classifySplitwiseRow({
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
    });
  }

  const unresolvedParticipants: Array<{
    rawName: string;
    reason: string;
    matchingPersonIds: string[];
  }> = [];
  for (const header of usedUnresolvedHeaders) {
    const column = resolvedByHeader.get(header);
    if (!column) continue;
    unresolvedParticipants.push({
      rawName: header,
      reason: column.reason ?? "Could not resolve this participant column.",
      matchingPersonIds: column.matchingPersonIds,
    });
  }
  // Also surface unresolved person columns that have no non-zero values yet so users can map proactively.
  for (const column of resolvedByHeader.values()) {
    if (
      column.suggestedRole === "net" &&
      (column.resolution === "ambiguous" || column.resolution === "unmapped") &&
      !unresolvedParticipants.some((u) => u.rawName === column.rawHeader)
    ) {
      unresolvedParticipants.push({
        rawName: column.rawHeader,
        reason: column.reason ?? "Could not resolve this participant column.",
        matchingPersonIds: column.matchingPersonIds,
      });
    }
  }

  return {
    mapping,
    columns: Array.from(resolvedByHeader.values()),
    unresolvedParticipants,
    rows,
    issues,
  };
}

// --- Imported net entries ----------------------------------------------------------
