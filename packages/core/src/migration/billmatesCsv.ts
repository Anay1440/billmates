import { parseCsv, serializeCsv } from "../common/csv";

export const BILLMATES_CSV_HEADERS = [
  "billmatesCsvVersion",
  "recordType",
  "sourceId",
  "groupId",
  "groupName",
  "date",
  "description",
  "category",
  "tagsJson",
  "currency",
  "totalMinor",
  "splitMethod",
  "participantsJson",
  "contributionsJson",
  "exactSharesJson",
  "percentageSharesJson",
  "weightedSharesJson",
  "itemizedJson",
  "splitDetailsJson",
  "importedNetJson",
  "fromPersonId",
  "toPersonId",
  "amountMinor",
  "note",
  "createdByName",
  "sourceLabel",
  "status",
] as const;

export interface BillMatesCsvRecord {
  readonly recordType: "expense" | "repayment";
  readonly sourceId: string;
  readonly groupId: string;
  readonly groupName: string;
  readonly date: string;
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly currency: string;
  readonly totalMinor?: number | null;
  readonly splitMethod?: string | null;
  readonly participants?: readonly unknown[];
  readonly contributions?: readonly unknown[];
  readonly exactShares?: readonly unknown[];
  readonly percentageShares?: readonly unknown[];
  readonly weightedShares?: readonly unknown[];
  readonly itemized?: unknown;
  readonly splitDetails?: unknown;
  readonly importedNet?: unknown;
  readonly fromPersonId?: string | null;
  readonly toPersonId?: string | null;
  readonly amountMinor?: number | null;
  readonly note?: string | null;
  readonly createdByName?: string | null;
  readonly sourceLabel?: string | null;
  readonly status?: string | null;
}

export function serializeBillMatesCsv(
  records: readonly BillMatesCsvRecord[],
): string {
  const rows = records.map((record) => [
    "1",
    record.recordType,
    record.sourceId,
    record.groupId,
    record.groupName,
    record.date,
    record.description,
    record.category,
    JSON.stringify(record.tags ?? []),
    record.currency,
    record.totalMinor ?? "",
    record.splitMethod ?? "",
    JSON.stringify(record.participants ?? []),
    JSON.stringify(record.contributions ?? []),
    JSON.stringify(record.exactShares ?? []),
    JSON.stringify(record.percentageShares ?? []),
    JSON.stringify(record.weightedShares ?? []),
    record.itemized !== undefined && record.itemized !== null
      ? JSON.stringify(record.itemized)
      : "",
    record.splitDetails !== undefined && record.splitDetails !== null
      ? JSON.stringify(record.splitDetails)
      : "",
    record.importedNet !== undefined && record.importedNet !== null
      ? JSON.stringify(record.importedNet)
      : "",
    record.fromPersonId ?? "",
    record.toPersonId ?? "",
    record.amountMinor ?? "",
    record.note ?? "",
    record.createdByName ?? "",
    record.sourceLabel ?? "",
    record.status ?? "active",
  ]);
  return serializeCsv(BILLMATES_CSV_HEADERS, rows);
}

export interface ParsedBillMatesCsvRecord {
  readonly recordType: "expense" | "repayment";
  readonly sourceId: string;
  readonly groupId: string | null;
  readonly groupName: string | null;
  readonly date: string;
  readonly description: string;
  readonly category: string;
  readonly tags: string[];
  readonly currency: string;
  readonly totalMinor: number | null;
  readonly splitMethod: string | null;
  readonly participants: unknown[];
  readonly contributions: unknown[];
  readonly exactShares: unknown[];
  readonly percentageShares: unknown[];
  readonly weightedShares: unknown[];
  readonly itemized: unknown;
  readonly splitDetails: unknown;
  readonly importedNet: unknown;
  readonly fromPersonId: string | null;
  readonly toPersonId: string | null;
  readonly amountMinor: number | null;
  readonly note: string | null;
  readonly createdByName: string | null;
  readonly sourceLabel: string | null;
  readonly status: string;
}

export function parseBillMatesCsv(content: string): {
  records: ParsedBillMatesCsvRecord[];
  errors: string[];
} {
  const parsed = parseCsv(content);
  const errors = [...parsed.errors];
  const headerIndex = new Map<string, number>();
  parsed.headers.forEach((header, index) => {
    if (!headerIndex.has(header)) headerIndex.set(header, index);
  });
  const required = ["recordType", "sourceId", "currency"];
  for (const header of required) {
    if (!headerIndex.has(header)) {
      errors.push(`Missing required BillMates CSV column: ${header}.`);
      return { records: [], errors };
    }
  }

  const cell = (cells: readonly string[], name: string): string => {
    const idx = headerIndex.get(name);
    return idx === undefined ? "" : (cells[idx] ?? "").trim();
  };
  const parseJson = (
    raw: string,
    fallback: unknown,
    column: string,
    rowNumber: number,
  ): unknown => {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      errors.push(`Row ${rowNumber}: invalid JSON in ${column}.`);
      return fallback;
    }
  };
  const parseInteger = (
    raw: string,
    column: string,
    rowNumber: number,
  ): number | null => {
    if (!raw) return null;
    if (!/^-?\d+$/.test(raw)) {
      errors.push(
        `Row ${rowNumber}: ${column} must be an integer in minor units.`,
      );
      return null;
    }
    const n = Number(raw);
    if (!Number.isSafeInteger(n)) {
      errors.push(
        `Row ${rowNumber}: ${column} is outside the supported integer range.`,
      );
      return null;
    }
    return n;
  };

  const records: ParsedBillMatesCsvRecord[] = [];
  const sourceIds = new Set<string>();
  for (const row of parsed.rows) {
    if (
      headerIndex.has("billmatesCsvVersion") &&
      cell(row.cells, "billmatesCsvVersion") !== "1"
    ) {
      errors.push(
        "Row " + row.rowNumber + ": expected BillMates CSV version 1.",
      );
    }
    const sourceId = cell(row.cells, "sourceId");
    if (!sourceId || sourceIds.has(sourceId)) {
      errors.push(
        "Row " + row.rowNumber + ": sourceId must be present and unique.",
      );
    }
    sourceIds.add(sourceId);
    const recordTypeRaw = cell(row.cells, "recordType").toLowerCase();
    if (recordTypeRaw !== "expense" && recordTypeRaw !== "repayment") {
      errors.push(
        `Row ${row.rowNumber}: unsupported recordType "${recordTypeRaw}".`,
      );
      continue;
    }
    records.push({
      recordType: recordTypeRaw,
      sourceId,
      groupId: cell(row.cells, "groupId") || null,
      groupName: cell(row.cells, "groupName") || null,
      date: cell(row.cells, "date"),
      description: cell(row.cells, "description"),
      category: cell(row.cells, "category") || "General",
      tags: parseJson(
        cell(row.cells, "tagsJson"),
        [],
        "tagsJson",
        row.rowNumber,
      ) as string[],
      currency: cell(row.cells, "currency").toUpperCase(),
      totalMinor: parseInteger(
        cell(row.cells, "totalMinor"),
        "totalMinor",
        row.rowNumber,
      ),
      splitMethod: cell(row.cells, "splitMethod") || null,
      participants: parseJson(
        cell(row.cells, "participantsJson"),
        [],
        "participantsJson",
        row.rowNumber,
      ) as unknown[],
      contributions: parseJson(
        cell(row.cells, "contributionsJson"),
        [],
        "contributionsJson",
        row.rowNumber,
      ) as unknown[],
      exactShares: parseJson(
        cell(row.cells, "exactSharesJson"),
        [],
        "exactSharesJson",
        row.rowNumber,
      ) as unknown[],
      percentageShares: parseJson(
        cell(row.cells, "percentageSharesJson"),
        [],
        "percentageSharesJson",
        row.rowNumber,
      ) as unknown[],
      weightedShares: parseJson(
        cell(row.cells, "weightedSharesJson"),
        [],
        "weightedSharesJson",
        row.rowNumber,
      ) as unknown[],
      itemized: parseJson(
        cell(row.cells, "itemizedJson"),
        null,
        "itemizedJson",
        row.rowNumber,
      ),
      splitDetails: parseJson(
        cell(row.cells, "splitDetailsJson"),
        null,
        "splitDetailsJson",
        row.rowNumber,
      ),
      importedNet: parseJson(
        cell(row.cells, "importedNetJson"),
        null,
        "importedNetJson",
        row.rowNumber,
      ),
      fromPersonId: cell(row.cells, "fromPersonId") || null,
      toPersonId: cell(row.cells, "toPersonId") || null,
      amountMinor: parseInteger(
        cell(row.cells, "amountMinor"),
        "amountMinor",
        row.rowNumber,
      ),
      note: cell(row.cells, "note") || null,
      createdByName: cell(row.cells, "createdByName") || null,
      sourceLabel: cell(row.cells, "sourceLabel") || null,
      status: cell(row.cells, "status") || "active",
    });
  }
  return { records: errors.length ? [] : records, errors };
}

// --- Splitwise preview / reconciliation -------------------------------------------
