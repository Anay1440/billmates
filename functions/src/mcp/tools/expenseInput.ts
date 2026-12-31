import {
  createExpenseInputSchema,
  expenseContributionSchema,
  expenseExactShareInputSchema,
  expensePercentageShareInputSchema,
  expenseWeightedShareInputSchema,
  splitMethodSchema,
} from "@billmates/schemas";
import { z } from "zod";
import * as fields from "../../common/mcpFields";

const person = {
  personId: z.string().optional().describe("Participant ID from the selected ledger. Use this or name."),
  name: z.string().optional().describe("Unique display name, @username or 'me'."),
};
const decimal = z
  .union([z.number().nonnegative(), z.string().min(1)])
  .optional()
  .describe("Decimal in major units. Omit if supplying the integer minor-unit value.");
const names = z
  .array(z.string().min(1))
  .min(1)
  .max(50)
  .optional()
  .describe("Alternative to participantIds. Include 'me' only if the user shares this cost.");

export const itemizedToolInput = z.object({
  items: z
    .array(
      z.object({
        description: z.string().max(120).optional().describe("Name of this line item."),
        amountMinor: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe("Line total in minor units before adjustments."),
        amount: decimal,
        participantIds: createExpenseInputSchema.shape.participantIds.describe(
          "People sharing this line equally.",
        ),
        participantNames: names,
      }),
    )
    .min(1)
    .max(50)
    .describe("Give each line an amount or amountMinor and the people who share it."),
  discountMinor: z.number().int().nonnegative().default(0).describe("Discount to subtract in minor units."),
  taxMinor: z.number().int().nonnegative().default(0).describe("Tax to add in minor units."),
  tipMinor: z.number().int().nonnegative().default(0).describe("Tip to add in minor units."),
});

export const splitHelp =
  "Use participantIds for equal, exactShares for exact, percentageShares for percentage, weightedShares for shares, or itemized for line items.";
export const itemized = itemizedToolInput
  .optional()
  .describe("For itemized splits, omit the total to derive it from items minus discount plus tax and tip.");
export const expenseDate = createExpenseInputSchema.shape.expenseDate.describe(
  "ISO 8601 date or timestamp of the expense.",
);

export const expenseToolInput = z.object({
  description: createExpenseInputSchema.shape.description.describe("Short label for the expense."),
  category: createExpenseInputSchema.shape.category.describe(
    "Expense category, including a custom category.",
  ),
  tags: createExpenseInputSchema.shape.tags.describe("Labels for organizing this expense."),
  scopeType: createExpenseInputSchema.shape.scopeType.describe(
    "Group needs groupId or groupName. Standalone includes you and at least one other person. With 3+ people you must be sole payer. For private personal expenses omit people and splits.",
  ),
  ...fields.groupTarget,
  amount: fields.amount,
  amountMinor: createExpenseInputSchema.shape.amountMinor.describe(
    "Integer minor units instead of amount, e.g. 1250 for INR 12.50.",
  ),
  currency: createExpenseInputSchema.shape.currency.describe(
    "Defaults to group currency, then user currency.",
  ),
  splitMethod: splitMethodSchema.default("equal").describe(splitHelp),
  payerId: createExpenseInputSchema.shape.payerId.describe(
    "Single payer's person ID. Defaults to the signed-in user.",
  ),
  payerName: z.string().optional().describe("Alternative to payerId. Use a unique name, @username or 'me'."),
  contributions: z
    .array(
      z.object({
        ...person,
        paidMinor: expenseContributionSchema.shape.paidMinor.optional(),
        amount: decimal,
      }),
    )
    .min(1)
    .max(50)
    .optional()
    .describe("Use instead of a single payer. Payments must sum to the total independently of shares."),
  participantIds: createExpenseInputSchema.shape.participantIds.describe(
    "Equal split only. Include everyone owing a share, including the payer if applicable. Defaults to all active group members.",
  ),
  participantNames: names,
  exactShares: z
    .array(
      z.object({
        ...person,
        shareMinor: expenseExactShareInputSchema.shape.shareMinor.optional(),
        amount: decimal,
      }),
    )
    .min(1)
    .max(50)
    .optional()
    .describe("Exact cost per person. Shares must sum to the total."),
  percentageShares: z
    .array(
      z.object({
        ...person,
        percent: expensePercentageShareInputSchema.shape.percent,
      }),
    )
    .min(1)
    .max(50)
    .optional()
    .describe("Percentages must sum to 100. Use 25 for a quarter."),
  weightedShares: z
    .array(
      z.object({
        ...person,
        weight: expenseWeightedShareInputSchema.shape.weight,
      }),
    )
    .min(1)
    .max(50)
    .optional()
    .describe("Relative weights for splitMethod shares, e.g. 2 and 1. At least one must be positive."),
  itemized,
  retryKey: fields.retryKey,
});
