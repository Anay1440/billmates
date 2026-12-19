import { z } from "zod";
import { currencyCodeSchema } from "./account";
import {
  expenseCategorySchema,
  expenseContributionSchema,
  expenseExactShareInputSchema,
  expenseImportSourceSchema,
  expenseParticipantShareSchema,
  expensePercentageShareInputSchema,
  expenseSplitMethodSchema,
  expenseTagSchema,
  expenseWeightedShareInputSchema,
  importedNetMetaSchema,
  itemizedConfigInputSchema,
  pairAllocationSchema,
  scopeTypeSchema,
  sourceChannelSchema,
  splitMethodSchema,
} from "./expenseTypes";

export * from "./expenseTypes";

export const createExpenseInputSchema = z.object({
  scopeType: scopeTypeSchema.default("group"),
  groupId: z.string().trim().min(1).optional(),
  description: z
    .string()
    .trim()
    .min(1, "Description is required")
    .max(160, "Description must be 160 characters or fewer"),
  amountMinor: z
    .number()
    .int("Amount must be an integer in minor units")
    .min(1, "Amount must be greater than zero")
    .max(999999999, "Amount exceeds supported maximum")
    .optional(),
  currency: currencyCodeSchema.optional(),
  splitMethod: splitMethodSchema.default("equal"),
  payerId: z.string().trim().min(1).optional(),
  contributions: z.array(expenseContributionSchema).min(1).max(50).optional(),
  participantIds: z.array(z.string().trim().min(1)).min(1).max(50).optional(),
  exactShares: z.array(expenseExactShareInputSchema).min(1).max(50).optional(),
  percentageShares: z.array(expensePercentageShareInputSchema).min(1).max(50).optional(),
  weightedShares: z.array(expenseWeightedShareInputSchema).min(1).max(50).optional(),
  itemized: itemizedConfigInputSchema.optional(),
  category: expenseCategorySchema.default("General"),
  tags: z.array(expenseTagSchema).max(10).default([]),
  expenseDate: z.string().trim().min(1).optional(),
  retryKey: z.string().trim().min(1, "Retry key is required").max(128),
});
export type CreateExpenseInput = z.infer<typeof createExpenseInputSchema>;

// Preserve Phase 3 symbol name for backward compatibility.
export const createEqualExpenseInputSchema = z.object({
  scopeType: z.literal("group").default("group"),
  groupId: z.string().trim().min(1, "Select a group"),
  description: z
    .string()
    .trim()
    .min(1, "Description is required")
    .max(160, "Description must be 160 characters or fewer"),
  amountMinor: z
    .number()
    .int("Amount must be an integer in minor units")
    .min(1, "Amount must be greater than zero")
    .max(999999999, "Amount exceeds supported maximum"),
  currency: currencyCodeSchema.optional(),
  payerId: z.string().trim().min(1).optional(),
  participantIds: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one participant")
    .max(50, "Too many participants"),
  expenseDate: z.string().trim().min(1).optional(),
  retryKey: z.string().trim().min(1, "Retry key is required").max(128),
});
export type CreateEqualExpenseInput = z.infer<typeof createEqualExpenseInputSchema>;

export const editExpenseInputSchema = z.object({
  expenseId: z.string().trim().min(1),
  expectedVersion: z.number().int().min(1),
  description: z
    .string()
    .trim()
    .min(1, "Description is required")
    .max(160, "Description must be 160 characters or fewer")
    .optional(),
  amountMinor: z
    .number()
    .int("Amount must be an integer in minor units")
    .min(1, "Amount must be greater than zero")
    .max(999999999, "Amount exceeds supported maximum")
    .optional(),
  currency: currencyCodeSchema.optional(),
  splitMethod: splitMethodSchema.optional(),
  payerId: z.string().trim().min(1).optional(),
  contributions: z.array(expenseContributionSchema).min(1).max(50).optional(),
  participantIds: z.array(z.string().trim().min(1)).min(1).max(50).optional(),
  exactShares: z.array(expenseExactShareInputSchema).min(1).max(50).optional(),
  percentageShares: z.array(expensePercentageShareInputSchema).min(1).max(50).optional(),
  weightedShares: z.array(expenseWeightedShareInputSchema).min(1).max(50).optional(),
  itemized: itemizedConfigInputSchema.optional(),
  category: expenseCategorySchema.optional(),
  tags: z.array(expenseTagSchema).max(10).optional(),
  expenseDate: z.string().trim().min(1).optional(),
  retryKey: z.string().trim().min(1, "Retry key is required").max(128),
});
export type EditExpenseInput = z.infer<typeof editExpenseInputSchema>;

export const deleteExpenseInputSchema = z.object({
  expenseId: z.string().trim().min(1),
  expectedVersion: z.number().int().min(1),
  retryKey: z.string().trim().min(1, "Retry key is required").max(128),
});
export type DeleteExpenseInput = z.infer<typeof deleteExpenseInputSchema>;

export const expenseSchema = z
  .object({
    expenseId: z.string().min(1),
    scopeId: z.string().min(1),
    scopeType: scopeTypeSchema,
    groupId: z.string().nullable(),
    groupName: z.string().nullable(),
    description: z.string().min(1),
    currency: currencyCodeSchema,
    totalMinor: z.number().int().min(1),
    splitMethod: expenseSplitMethodSchema,
    category: z.string().default("General"),
    tags: z.array(z.string()).default([]),
    splitDetails: z.record(z.string(), z.unknown()).optional(),
    participants: z.array(expenseParticipantShareSchema).min(1),
    participantIds: z.array(z.string().min(1)).min(1),
    pairAllocations: z.array(pairAllocationSchema).default([]),
    importedNet: importedNetMetaSchema.optional(),
    importSource: expenseImportSourceSchema.optional(),
    authorizedUids: z.array(z.string().min(1)).min(1),
    status: z.enum(["active", "deleted"]),
    version: z.number().int().min(1),
    expenseDate: z.string(),
    createdBy: z.string().min(1),
    createdByName: z.string().min(1),
    sourceChannel: sourceChannelSchema,
    sourceLabel: z.string().min(1),
    deletedAt: z.string().nullable().default(null),
    deletedBy: z.string().nullable().default(null),
    deletedByName: z.string().nullable().default(null),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .refine(
    (expense) =>
      expense.splitMethod !== "imported_net" ||
      (expense.importedNet !== undefined &&
        expense.importedNet.netAllocations.reduce((sum, allocation) => sum + allocation.netMinor, 0) === 0),
    {
      message: "Imported net entries require zero-sum imported net allocations.",
      path: ["importedNet"],
    },
  );
export type ExpenseRecord = z.infer<typeof expenseSchema>;

export const expenseRevisionSnapshotSchema = z.object({
  expenseDate: z.string().optional(),
  splitDetails: z.record(z.string(), z.unknown()).optional(),
  pairAllocations: z.array(pairAllocationSchema).optional(),
  description: z.string().min(1),
  currency: currencyCodeSchema,
  totalMinor: z.number().int().min(0),
  splitMethod: expenseSplitMethodSchema.optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
  status: z.enum(["active", "deleted"]).optional(),
  participants: z.array(expenseParticipantShareSchema),
});

export const expenseRevisionSchema = z.object({
  revisionId: z.string().min(1),
  expenseId: z.string().min(1),
  version: z.number().int().min(1),
  action: z.enum(["create", "edit", "delete", "restore"]),
  actorUid: z.string().min(1),
  actorName: z.string().min(1),
  sourceChannel: sourceChannelSchema,
  sourceLabel: z.string().min(1),
  authorizedUids: z.array(z.string().min(1)).optional(),
  createdAt: z.string(),
  summary: z.string().min(1),
  before: expenseRevisionSnapshotSchema.optional(),
  after: expenseRevisionSnapshotSchema,
});
export type ExpenseRevision = z.infer<typeof expenseRevisionSchema>;

export const balanceRecordSchema = z.object({
  balanceId: z.string().min(1),
  scopeId: z.string().min(1),
  scopeType: z.enum(["group", "standalone"]),
  groupId: z.string().nullable(),
  currency: currencyCodeSchema,
  personId: z.string().min(1),
  uid: z.string().nullable(),
  displayName: z.string().min(1),
  netMinor: z.number().int(),
  authorizedUids: z.array(z.string().min(1)).min(1),
  updatedAt: z.string(),
});
export type BalanceRecord = z.infer<typeof balanceRecordSchema>;

export const pairBalanceRecordSchema = z.object({
  pairId: z.string().min(1),
  scopeId: z.string().min(1),
  scopeType: z.enum(["group", "standalone"]),
  groupId: z.string().nullable(),
  currency: currencyCodeSchema,
  personLow: z.string().min(1),
  personHigh: z.string().min(1),
  personLowName: z.string().min(1),
  personHighName: z.string().min(1),
  /** Positive means personHigh owes personLow; negative means personLow owes personHigh. */
  amountMinor: z.number().int(),
  authorizedUids: z.array(z.string().min(1)).min(1),
  updatedAt: z.string(),
});
export type PairBalanceRecord = z.infer<typeof pairBalanceRecordSchema>;

export const expenseCommandResultSchema = z.object({
  operationId: z.string().min(1),
  replayed: z.boolean(),
  expense: expenseSchema,
  balances: z.array(balanceRecordSchema),
  receiptText: z.string().min(1),
});
export type ExpenseCommandResult = z.infer<typeof expenseCommandResultSchema>;

// Preserve Phase 3 symbol names.
export const createEqualExpenseResultSchema = expenseCommandResultSchema;
export type CreateEqualExpenseResult = ExpenseCommandResult;
