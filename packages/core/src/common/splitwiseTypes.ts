export type ImportIssueSeverity = "error" | "warning" | "info";

export interface ImportIssueLike {
  code: string;
  message: string;
  severity: ImportIssueSeverity;
}

export interface ImportPersonLike {
  readonly personId: string;
  readonly displayName: string;
  readonly username?: string | null;
  readonly status?: "active" | "former";
}

export type ParticipantMappingLike =
  | { kind: "existing"; personId: string }
  | { kind: "guest"; displayName: string }
  | { kind: "ignore" };

export interface SplitwiseColumnMappingLike {
  dateColumn?: string;
  descriptionColumn?: string;
  categoryColumn?: string;
  costColumn?: string;
  currencyColumn?: string;
  netColumns: string[];
  ignoredColumns: string[];
}

export function suggestSplitwiseColumnMapping(
  headers: readonly string[],
): SplitwiseColumnMappingLike {
  const mapping: {
    dateColumn?: string;
    descriptionColumn?: string;
    categoryColumn?: string;
    costColumn?: string;
    currencyColumn?: string;
    netColumns: string[];
    ignoredColumns: string[];
  } = { netColumns: [], ignoredColumns: [] };
  const knownIgnore = new Set([
    "paid by",
    "paidby",
    "settlement",
    "settled",
    "id",
    "row id",
    "type",
  ]);
  for (const rawHeader of headers) {
    const header = rawHeader.trim();
    if (!header) continue;
    const lower = header.toLowerCase();
    if (!mapping.dateColumn && lower === "date") {
      mapping.dateColumn = header;
    } else if (
      !mapping.descriptionColumn &&
      ["description", "details", "note", "memo"].includes(lower)
    ) {
      mapping.descriptionColumn = header;
    } else if (
      !mapping.categoryColumn &&
      ["category", "categories"].includes(lower)
    ) {
      mapping.categoryColumn = header;
    } else if (
      !mapping.costColumn &&
      ["cost", "amount", "total"].includes(lower)
    ) {
      mapping.costColumn = header;
    } else if (
      !mapping.currencyColumn &&
      ["currency", "currency code"].includes(lower)
    ) {
      mapping.currencyColumn = header;
    } else if (knownIgnore.has(lower.replace(/\s+/g, " "))) {
      mapping.ignoredColumns.push(header);
    } else {
      mapping.netColumns.push(header);
    }
  }
  return mapping;
}

export interface ResolvedSplitwiseColumn {
  rawHeader: string;
  suggestedRole:
    | "date"
    | "description"
    | "category"
    | "cost"
    | "currency"
    | "net"
    | "ignore";
  resolution: "resolved" | "ambiguous" | "unmapped" | "not_person" | "ignored";
  resolvedPersonId: string | null;
  resolvedDisplayName: string | null;
  matchingPersonIds: string[];
  reason?: string;
}

export function splitwiseShares(row: SplitwisePreviewRow) {
  return row.netAllocations.map(({ personId, displayName, netMinor }) => {
    const paidMinor = netMinor > 0 ? row.amountMinor! : 0;
    return {
      personId,
      displayName,
      paidMinor,
      shareMinor: paidMinor - netMinor,
    };
  });
}

export interface SplitwisePreviewRow {
  rowId: string;
  rowNumber: number;
  sourceId: string;
  sourceRowId: string;
  kind:
    "expense" | "repayment" | "imported_net" | "summary" | "held" | "invalid";
  status: "ready" | "held" | "invalid" | "skipped";
  fingerprint: string;
  date: string | null;
  description: string;
  category: string;
  tags: string[];
  currency: string | null;
  amountMinor: number | null;
  splitMethod: string | null;
  netAllocations: Array<{
    personId: string;
    displayName: string;
    netMinor: number;
    rawHeader: string;
  }>;
  duplicateCandidate: boolean;
  duplicateOfRowIds: string[];
  issues: ImportIssueLike[];
}

export interface SplitwisePreviewResult {
  mapping: SplitwiseColumnMappingLike;
  columns: ResolvedSplitwiseColumn[];
  unresolvedParticipants: Array<{
    rawName: string;
    reason: string;
    matchingPersonIds: string[];
  }>;
  rows: SplitwisePreviewRow[];
  issues: ImportIssueLike[];
}

export function normalizeName(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}
