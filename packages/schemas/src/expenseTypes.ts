import { z } from "zod";

export const sourceChannelSchema = z.enum(["web", "mcp", "import"]);
export type SourceChannel = z.infer<typeof sourceChannelSchema>;

export const BUILT_IN_CATEGORIES = [
  "General",
  "Food & Dining",
  "Groceries",
  "Transport",
  "Travel",
  "Lodging",
  "Utilities",
  "Entertainment",
  "Shopping",
] as const;

export const expenseCategorySchema = z
  .string()
  .trim()
  .min(1, "Category is required")
  .max(40, "Category must be 40 characters or fewer");

export const expenseTagSchema = z
  .string()
  .trim()
  .min(1, "Tag cannot be empty")
  .max(30, "Tag must be 30 characters or fewer");

export const scopeTypeSchema = z.enum(["group", "standalone", "personal"]);
export type ScopeType = z.infer<typeof scopeTypeSchema>;

export const splitMethodSchema = z.enum(["equal", "exact", "percentage", "shares", "itemized"]);
export type SplitMethod = z.infer<typeof splitMethodSchema>;

export const expenseSplitMethodSchema = z.enum([
  "equal",
  "exact",
  "percentage",
  "shares",
  "itemized",
  "imported_net",
]);
export type ExpenseSplitMethod = z.infer<typeof expenseSplitMethodSchema>;

export const expenseContributionSchema = z.object({
  personId: z.string().trim().min(1).describe("Participant ID from the selected ledger."),
  paidMinor: z.number().int().min(0).describe("Amount paid in minor units."),
});
export type ExpenseContribution = z.infer<typeof expenseContributionSchema>;

export const expenseExactShareInputSchema = z.object({
  personId: z.string().trim().min(1).describe("Participant ID from the selected ledger."),
  shareMinor: z.number().int().min(0).describe("Share owed in minor units."),
});
export type ExpenseExactShareInput = z.infer<typeof expenseExactShareInputSchema>;

export const expensePercentageShareInputSchema = z.object({
  personId: z.string().trim().min(1).describe("Participant ID from the selected ledger."),
  percent: z.number().min(0).max(100).describe("Percentage of the total, e.g. 25 for a quarter."),
});
export type ExpensePercentageShareInput = z.infer<typeof expensePercentageShareInputSchema>;

export const expenseWeightedShareInputSchema = z.object({
  personId: z.string().trim().min(1).describe("Participant ID from the selected ledger."),
  weight: z.number().min(0).describe("Relative share of the cost, e.g. 2 for two parts."),
});
export type ExpenseWeightedShareInput = z.infer<typeof expenseWeightedShareInputSchema>;

export const expenseItemInputSchema = z
  .object({
    quantity: z.number().int().min(1).max(999999).optional(),
    description: z.string().trim().max(120).optional(),
    amountMinor: z.number().int().min(0),
    participantIds: z.array(z.string().trim().min(1)).min(1).max(50),
  })
  .refine(
    (row) => row.amountMinor % (row.quantity ?? 1) === 0,
    "Unit price must be a whole number of minor units.",
  );
export type ExpenseItemInputSchema = z.infer<typeof expenseItemInputSchema>;

const percentageRate = z
  .string()
  .regex(/^\d{1,3}(?:\.\d{1,4})?%$/)
  .optional();
export const itemizedConfigInputSchema = z.object({
  adjustmentRates: z
    .object({ discount: percentageRate, tax: percentageRate, tip: percentageRate })
    .optional(),
  items: z.array(expenseItemInputSchema).min(1).max(50),
  discountMinor: z.number().int().min(0).default(0),
  taxMinor: z.number().int().min(0).default(0),
  tipMinor: z.number().int().min(0).default(0),
  adjustmentAllocations: z
    .object({
      discount: z.array(expenseExactShareInputSchema).optional(),
      tax: z.array(expenseExactShareInputSchema).optional(),
      tip: z.array(expenseExactShareInputSchema).optional(),
    })
    .optional(),
});
export type ItemizedConfigInput = z.infer<typeof itemizedConfigInputSchema>;

export const expenseParticipantShareSchema = z.object({
  personId: z.string().min(1),
  displayName: z.string().min(1),
  paidMinor: z.number().int().min(0),
  shareMinor: z.number().int().min(0),
});
export type ExpenseParticipantShare = z.infer<typeof expenseParticipantShareSchema>;

export const pairAllocationSchema = z.object({
  pairKey: z.string().min(1),
  personLow: z.string().min(1),
  personHigh: z.string().min(1),
  deltaMinor: z.number().int(),
});
export type PairAllocation = z.infer<typeof pairAllocationSchema>;

export const importedNetAllocationSchema = z.object({
  personId: z.string().min(1),
  displayName: z.string().min(1),
  netMinor: z.number().int(),
});
export type ImportedNetAllocation = z.infer<typeof importedNetAllocationSchema>;

export const importedNetMetaSchema = z.object({
  source: z.enum(["splitwise", "billmates"]),
  sourceRowId: z.string().min(1),
  importId: z.string().min(1).optional(),
  netAllocations: z.array(importedNetAllocationSchema).min(2),
});
export type ImportedNetMeta = z.infer<typeof importedNetMetaSchema>;

export const expenseImportSourceSchema = z.object({
  importId: z.string().min(1),
  sourceId: z.string().min(1),
  sourceRowId: z.string().min(1),
  format: z.enum(["billmates_json", "billmates_csv", "splitwise_csv"]),
});
export type ExpenseImportSource = z.infer<typeof expenseImportSourceSchema>;
