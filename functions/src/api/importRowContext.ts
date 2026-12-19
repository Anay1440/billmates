import { type CurrencyCode, type ProjectedBalanceInputRow } from "@billmates/core";
import type { ImportJobRow, ImportPreviewRow } from "@billmates/schemas";
import { type ImportIssue } from "@billmates/schemas";
import { buildPersonResolver } from "../common/migrationHelpers";
import type { NormalizedBillMatesEntry } from "./normalizeImportEntries";

export interface ImportRowContext {
  entry: NormalizedBillMatesEntry;
  rowIssues: ImportIssue[];
  fingerprint: string;
  duplicateOfRowIds: string[];
  validCurrency: CurrencyCode;
  validAmount: number;
  resolver: ReturnType<typeof buildPersonResolver>;
  previewRows: ImportPreviewRow[];
  jobRows: ImportJobRow[];
  projectionInputs: ProjectedBalanceInputRow[];
  importId: string;
}
