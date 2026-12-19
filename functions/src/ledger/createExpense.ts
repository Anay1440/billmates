import { HttpsError } from "firebase-functions/v2/https";
import {
  createEqualExpenseInputSchema,
  type CreateEqualExpenseResult,
} from "@billmates/schemas";
import {
  EXPENSE_RATE_LIMIT_MAX,
  EXPENSE_RATE_LIMIT_WINDOW_MS,
  executeCreateExpense,
  RateLimitError,
  type ExpenseSource,
} from "./operations";

export {
  EXPENSE_RATE_LIMIT_MAX,
  EXPENSE_RATE_LIMIT_WINDOW_MS,
  executeCreateExpense,
  RateLimitError,
  type ExpenseSource,
};

export async function executeCreateEqualExpense(args: {
  actorUid: string;
  rawInput: unknown;
  source: ExpenseSource;
}): Promise<CreateEqualExpenseResult> {
  const parsed = createEqualExpenseInputSchema.safeParse(args.rawInput);
  if (!parsed.success) {
    throw new HttpsError(
      "invalid-argument",
      parsed.error.issues[0]?.message ?? "Invalid expense input.",
    );
  }
  return executeCreateExpense({
    actorUid: args.actorUid,
    rawInput: {
      ...parsed.data,
      splitMethod: "equal",
    },
    source: args.source,
  });
}
