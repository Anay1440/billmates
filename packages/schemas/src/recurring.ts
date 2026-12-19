import { z } from "zod";
import { currencyCodeSchema } from "./account";
import {
  expenseCategorySchema,
  expenseContributionSchema,
  expenseExactShareInputSchema,
  expensePercentageShareInputSchema,
  expenseSchema,
  expenseTagSchema,
  expenseWeightedShareInputSchema,
  itemizedConfigInputSchema,
  scopeTypeSchema,
  sourceChannelSchema,
  splitMethodSchema,
} from "./expenses";

// --- Phase 5: Recurring expenses, receipts, comments, push & account deletion ---

export const recurrenceFrequencySchema = z.enum(["daily", "weekly", "monthly", "yearly"]);
export type RecurrenceFrequencySchema = z.infer<typeof recurrenceFrequencySchema>;

export const scheduleStatusSchema = z.enum(["active", "paused", "ended"]);
export type ScheduleStatus = z.infer<typeof scheduleStatusSchema>;

export const schedulePausedReasonSchema = z.enum(["manual", "archived", "member_left", "account_closing"]);
export type SchedulePausedReason = z.infer<typeof schedulePausedReasonSchema>;

const isoDateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

export const createScheduleInputSchema = z.object({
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
  frequency: recurrenceFrequencySchema,
  firstDate: isoDateStringSchema,
  endDate: isoDateStringSchema.nullish(),
  timeZone: z.string().trim().min(1).max(80).default("UTC"),
  retryKey: z.string().trim().min(1, "Retry key is required").max(128),
});
export type CreateScheduleInput = z.infer<typeof createScheduleInputSchema>;

export const updateScheduleInputSchema = z
  .object({
    scheduleId: z.string().trim().min(1),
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
    frequency: recurrenceFrequencySchema.optional(),
    endDate: isoDateStringSchema.nullish(),
    timeZone: z.string().trim().min(1).max(80).optional(),
  })
  .refine((d) => Object.entries(d).some(([k, v]) => k !== "scheduleId" && v !== undefined), {
    message: "Provide at least one schedule field to update",
  });
export type UpdateScheduleInput = z.infer<typeof updateScheduleInputSchema>;

export const scheduleActionInputSchema = z.object({
  scheduleId: z.string().trim().min(1),
});
export type ScheduleActionInput = z.infer<typeof scheduleActionInputSchema>;

export const recurringExpenseSchema = z.object({
  scheduleId: z.string().min(1),
  scopeId: z.string().min(1),
  scopeType: scopeTypeSchema,
  groupId: z.string().nullable(),
  groupName: z.string().nullable(),
  description: z.string().min(1),
  amountMinor: z.number().int().min(1),
  currency: currencyCodeSchema,
  splitMethod: splitMethodSchema,
  payerId: z.string().nullable().optional(),
  contributions: z.array(expenseContributionSchema).optional(),
  participantIds: z.array(z.string().min(1)).min(1),
  equalShareIds: z.array(z.string().min(1)).min(1).optional(),
  exactShares: z.array(expenseExactShareInputSchema).optional(),
  percentageShares: z.array(expensePercentageShareInputSchema).optional(),
  weightedShares: z.array(expenseWeightedShareInputSchema).optional(),
  itemized: itemizedConfigInputSchema.optional(),
  category: z.string().default("General"),
  tags: z.array(z.string()).default([]),
  frequency: recurrenceFrequencySchema,
  anchorDate: isoDateStringSchema,
  timeZone: z.string().min(1),
  endDate: isoDateStringSchema.nullable(),
  nextOccurrenceIndex: z.number().int().min(0),
  nextOccurrenceDate: isoDateStringSchema.nullable(),
  nextRunAt: z.string().nullable(),
  postedCount: z.number().int().min(0).default(0),
  status: scheduleStatusSchema,
  pausedReason: schedulePausedReasonSchema.nullable().default(null),
  createdBy: z.string().min(1),
  createdByName: z.string().min(1),
  authorizedUids: z.array(z.string().min(1)).min(1),
  sourceChannel: sourceChannelSchema,
  sourceLabel: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RecurringExpenseRecord = z.infer<typeof recurringExpenseSchema>;

export const createScheduleResultSchema = z.object({
  operationId: z.string().min(1),
  replayed: z.boolean(),
  schedule: recurringExpenseSchema,
  initialExpense: expenseSchema.nullable(),
  summaryText: z.string().min(1),
});
export type CreateScheduleResult = z.infer<typeof createScheduleResultSchema>;
