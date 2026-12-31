import { editExpenseInputSchema } from "@billmates/schemas";
import { z } from "zod";

// Metadata for the public MCP catalog. Permissions are checked by each handler.
export const read = { readOnlyHint: true, openWorldHint: false };
export const append = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
export const change = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };
// These writes can fetch a client-supplied file from a supported HTTPS host.
export const fileWrite = { ...append, openWorldHint: true };

export const groupId = z.string().optional().describe("Group ID from list_groups or get_group.");
export const groupTarget = {
  groupId,
  groupName: z.string().optional().describe("Use a unique existing group name if groupId is unknown."),
};
export const retryKey = z
  .string()
  .min(1)
  .max(128)
  .optional()
  .describe(
    "Supply a new unique key for this operation. Reuse only for identical retries. Omitting it can cause duplicates.",
  );
export const approvalId = z
  .string()
  .regex(/^[^/]+$/)
  .optional()
  .describe(
    "Omit initially. After the user approves at approvalUrl, repeat the unchanged request with its approvalId.",
  );
export const expenseId = z.string().min(1).describe("Expense ID from list_expenses or a saved expense.");
export const expectedVersion = z
  .number()
  .int()
  .min(1)
  .describe(
    "Current expense.version from list_expenses or get_expense_history. Refresh and review conflicts before retrying.",
  );
export const scheduleId = z.string().min(1).describe("Recurring schedule ID from list_schedules.");
export const amount = z
  .union([z.number().positive(), z.string().min(1)])
  .optional()
  .describe("Decimal in major currency units, e.g. 12.50 for INR 12.50. Omit amountMinor when using this.");
export const amountMinor = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe("Total in integer minor units, e.g. 1250 for INR 12.50 or 1250 for JPY 1250.");
export const timeZone = z
  .string()
  .min(1)
  .max(80)
  .describe("IANA time zone for local dates, e.g. Asia/Kolkata.");

const edit = editExpenseInputSchema.shape;
export const expenseChanges = {
  description: edit.description.describe("New expense label."),
  currency: edit.currency.describe("New currency code. Changing it does not convert the amount."),
  amountMinor: edit.amountMinor.describe(
    "Replacement total in integer minor units, e.g. 1250 for INR 12.50.",
  ),
  category: edit.category.describe("Replacement expense category."),
  tags: edit.tags.describe("Replace all tags. Send an empty list to clear them."),
};
