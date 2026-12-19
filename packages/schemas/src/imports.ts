import { z } from "zod";
import { currencyCodeSchema, displayNameSchema } from "./account";
import {
  expenseSplitMethodSchema,
  expenseContributionSchema,
  expenseExactShareInputSchema,
  expenseParticipantShareSchema,
  expensePercentageShareInputSchema,
  expenseWeightedShareInputSchema,
  importedNetAllocationSchema,
  importedNetMetaSchema,
  itemizedConfigInputSchema,
} from "./expenses";

// --- Phase 6: Migration, imports/exports and currency estimates ---

export const importFormatSchema = z.enum(["auto", "billmates_json", "billmates_csv", "splitwise_csv"]);
export type ImportFormat = z.infer<typeof importFormatSchema>;

export const concreteImportFormatSchema = z.enum(["billmates_json", "billmates_csv", "splitwise_csv"]);
export type ConcreteImportFormat = z.infer<typeof concreteImportFormatSchema>;

export const importIssueSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  severity: z.enum(["error", "warning", "info"]),
});
export type ImportIssue = z.infer<typeof importIssueSchema>;

export const importParticipantMappingSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("existing"),
    personId: z.string().trim().min(1),
  }),
  z.object({
    kind: z.literal("guest"),
    displayName: displayNameSchema,
  }),
  z.object({
    kind: z.literal("ignore"),
  }),
]);
export type ImportParticipantMapping = z.infer<typeof importParticipantMappingSchema>;

export const importColumnMappingSchema = z.object({
  dateColumn: z.string().min(1).optional(),
  descriptionColumn: z.string().min(1).optional(),
  categoryColumn: z.string().min(1).optional(),
  costColumn: z.string().min(1).optional(),
  currencyColumn: z.string().min(1).optional(),
  netColumns: z.array(z.string().min(1)).default([]),
  ignoredColumns: z.array(z.string().min(1)).default([]),
});
export type ImportColumnMapping = z.infer<typeof importColumnMappingSchema>;

const importIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[^/]+$/);

export const importPreviewInputSchema = z.object({
  assumeSinglePayer: z.boolean().optional(),
  groupId: z.string().trim().min(1),
  format: importFormatSchema.default("auto"),
  content: z.string().min(1).max(2_000_000),
  columnMapping: importColumnMappingSchema.optional(),
  participantMappings: z.record(z.string(), importParticipantMappingSchema).default({}),
  importId: importIdSchema.optional(),
});
export type ImportPreviewInput = z.infer<typeof importPreviewInputSchema>;

export const importPreviewParticipantSchema = z.object({
  personId: z.string().min(1),
  displayName: z.string().min(1),
  netMinor: z.number().int(),
});
export type ImportPreviewParticipant = z.infer<typeof importPreviewParticipantSchema>;

export const importPreviewColumnSchema = z.object({
  rawHeader: z.string(),
  suggestedRole: z.enum(["date", "description", "category", "cost", "currency", "net", "ignore"]),
  resolution: z.enum(["resolved", "ambiguous", "unmapped", "not_person", "ignored"]),
  resolvedPersonId: z.string().nullable(),
  resolvedDisplayName: z.string().nullable(),
});
export type ImportPreviewColumn = z.infer<typeof importPreviewColumnSchema>;

export const importUnresolvedParticipantSchema = z.object({
  rawName: z.string(),
  reason: z.string(),
  matchingPersonIds: z.array(z.string()).default([]),
});
export type ImportUnresolvedParticipant = z.infer<typeof importUnresolvedParticipantSchema>;

export const importPlanStatusSchema = z.enum(["ready", "held", "invalid", "skipped"]);
export type ImportPlanStatus = z.infer<typeof importPlanStatusSchema>;

export const importPlanKindSchema = z.enum([
  "expense",
  "repayment",
  "imported_net",
  "summary",
  "held",
  "invalid",
]);
export type ImportPlanKind = z.infer<typeof importPlanKindSchema>;

export const importPreviewRowSchema = z.object({
  rowId: z.string().min(1),
  rowNumber: z.number().int().min(1),
  kind: importPlanKindSchema,
  status: importPlanStatusSchema,
  fingerprint: z.string().min(1),
  date: z.string().nullable(),
  description: z.string(),
  category: z.string().default("General"),
  tags: z.array(z.string()).default([]),
  currency: currencyCodeSchema.nullable(),
  amountMinor: z.number().int().nullable(),
  splitMethod: z.string().nullable(),
  participants: z.array(importPreviewParticipantSchema).default([]),
  netAllocations: z.array(importedNetAllocationSchema).default([]),
  duplicateCandidate: z.boolean().default(false),
  duplicateOfRowIds: z.array(z.string()).default([]),
  issues: z.array(importIssueSchema).default([]),
});
export type ImportPreviewRow = z.infer<typeof importPreviewRowSchema>;

export const importProjectedBalanceSchema = z.object({
  currency: currencyCodeSchema,
  personId: z.string().min(1),
  displayName: z.string().min(1),
  netMinor: z.number().int(),
});
export type ImportProjectedBalance = z.infer<typeof importProjectedBalanceSchema>;

export const importCurrencyTotalSchema = z.object({
  currency: currencyCodeSchema,
  expenseTotalMinor: z.number().int(),
  netMinor: z.number().int(),
});
export type ImportCurrencyTotal = z.infer<typeof importCurrencyTotalSchema>;

export const importPreviewResultSchema = z.object({
  format: concreteImportFormatSchema,
  groupId: z.string().min(1),
  importId: z.string().min(1),
  columns: z.array(importPreviewColumnSchema).default([]),
  detectedMapping: importColumnMappingSchema,
  unresolvedParticipants: z.array(importUnresolvedParticipantSchema).default([]),
  rows: z.array(importPreviewRowSchema),
  counts: z.object({
    total: z.number().int().min(0),
    ready: z.number().int().min(0),
    held: z.number().int().min(0),
    invalid: z.number().int().min(0),
    skipped: z.number().int().min(0),
    duplicates: z.number().int().min(0),
    expenses: z.number().int().min(0),
    repayments: z.number().int().min(0),
    importedNet: z.number().int().min(0),
  }),
  projectedBalances: z.array(importProjectedBalanceSchema).default([]),
  totalsByCurrency: z.array(importCurrencyTotalSchema).default([]),
  issues: z.array(importIssueSchema).default([]),
});
export type ImportPreviewResult = z.infer<typeof importPreviewResultSchema>;

export const importJobStatusSchema = z.enum(["pending", "processing", "completed", "failed"]);
export type ImportJobStatus = z.infer<typeof importJobStatusSchema>;

export const importJobRowSchema = z.object({
  rowId: z.string().min(1),
  rowNumber: z.number().int().min(1),
  sourceId: z.string().min(1),
  sourceRowId: z.string().min(1),
  kind: importPlanKindSchema,
  planStatus: importPlanStatusSchema,
  status: z.enum(["ready", "imported", "replayed", "held", "invalid", "skipped", "failed"]),
  fingerprint: z.string().min(1),
  date: z.string().nullable(),
  description: z.string(),
  category: z.string().default("General"),
  tags: z.array(z.string()).default([]),
  currency: currencyCodeSchema.nullable(),
  amountMinor: z.number().int().nullable(),
  splitMethod: z.enum(["equal", "exact", "percentage", "shares", "itemized"]).nullable(),
  participants: z.array(expenseParticipantShareSchema).default([]),
  participantIds: z.array(z.string()).default([]),
  contributions: z.array(expenseContributionSchema).default([]),
  exactShares: z.array(expenseExactShareInputSchema).default([]),
  percentageShares: z.array(expensePercentageShareInputSchema).default([]),
  weightedShares: z.array(expenseWeightedShareInputSchema).default([]),
  itemized: itemizedConfigInputSchema.optional(),
  splitDetails: z.record(z.string(), z.unknown()).optional(),
  importedNet: importedNetMetaSchema.optional(),
  repayment: z
    .object({
      fromPersonId: z.string().min(1),
      toPersonId: z.string().min(1),
      amountMinor: z.number().int().min(1),
      currency: currencyCodeSchema,
      note: z.string().nullable().optional(),
      settlementDate: z.string(),
    })
    .nullable()
    .optional(),
  duplicateCandidate: z.boolean().default(false),
  issues: z.array(importIssueSchema).default([]),
  resultId: z.string().nullable().default(null),
  processedAt: z.string().nullable().default(null),
});
export type ImportJobRow = z.infer<typeof importJobRowSchema>;

export const importJobSchema = z.object({
  undoneAt: z.string().nullable().optional(),
  undoSkipped: z.number().int().nonnegative().optional(),
  undoIndex: z.number().int().nonnegative().optional(),
  importId: z.string().min(1),
  ownerUid: z.string().min(1),
  groupId: z.string().min(1),
  format: concreteImportFormatSchema,
  fileName: z.string().nullable().default(null),
  status: importJobStatusSchema,
  rows: z.array(importJobRowSchema),
  nextIndex: z.number().int().min(0),
  importedCount: z.number().int().min(0),
  replayedCount: z.number().int().min(0),
  heldCount: z.number().int().min(0),
  invalidCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  failedCount: z.number().int().min(0).default(0),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable().default(null),
  lastError: z.string().nullable().default(null),
});
export type ImportJob = z.infer<typeof importJobSchema>;

export const importJobSummarySchema = importJobSchema.omit({
  rows: true,
});
export type ImportJobSummary = z.infer<typeof importJobSummarySchema>;

export const createImportJobInputSchema = importPreviewInputSchema.extend({
  fileName: z.string().trim().min(1).max(200).optional(),
});
export type CreateImportJobInput = z.infer<typeof createImportJobInputSchema>;

export const createImportJobResultSchema = z.object({
  job: importJobSummarySchema,
  created: z.boolean(),
});
export type CreateImportJobResult = z.infer<typeof createImportJobResultSchema>;

export const processImportJobInputSchema = z.object({
  importId: importIdSchema,
  maxRows: z.number().int().min(1).max(25).default(10),
});
export type ProcessImportJobInput = z.infer<typeof processImportJobInputSchema>;

export const processImportJobResultSchema = z.object({
  job: importJobSummarySchema,
  processedThisCall: z.number().int().min(0),
  done: z.boolean(),
});
export type ProcessImportJobResult = z.infer<typeof processImportJobResultSchema>;

export const legacyImportIdsSchema = z.array(importIdSchema).min(1).max(60);

export const getImportJobInputSchema = z.object({
  importId: importIdSchema,
});
export type GetImportJobInput = z.infer<typeof getImportJobInputSchema>;

// Validate decoded CSV cells before resolving people or iterating nested values.
export const billMatesCsvFieldsSchema = z
  .object({
    tags: z.array(z.string()),
    status: z.enum(["active", "deleted"]),
    splitMethod: expenseSplitMethodSchema.nullable(),
    participants: z.array(expenseParticipantShareSchema),
    contributions: z.array(expenseContributionSchema),
    exactShares: z.array(expenseExactShareInputSchema),
    percentageShares: z.array(expensePercentageShareInputSchema),
    weightedShares: z.array(expenseWeightedShareInputSchema),
    itemized: itemizedConfigInputSchema.nullable(),
    importedNet: importedNetMetaSchema.nullable(),
  })
  .refine((row) => (row.splitMethod === "imported_net") === Boolean(row.importedNet), {
    message: "Imported net details must match the split method.",
  });
