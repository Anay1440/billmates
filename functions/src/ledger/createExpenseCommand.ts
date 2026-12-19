import type { CreateExpenseInput } from "@billmates/schemas";
import { createExpenseInputSchema, type ExpenseCommandResult } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { runLedgerTransaction, type ExpenseSource } from "../common/operationsShared";
import { dispatchWebPushNotifications } from "../triggers/notifications";
import { createExpenseInTx } from "./expenseCreate";
export async function executeCreateExpense(args: {
  actorUid: string;
  rawInput: unknown;
  source: ExpenseSource;
}): Promise<ExpenseCommandResult> {
  const parsed = createExpenseInputSchema.safeParse(args.rawInput);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", parsed.error.issues[0]?.message ?? "Invalid expense input.");
  }
  const input: CreateExpenseInput = parsed.data;
  if (input.scopeType === "group" && !input.groupId) {
    throw new HttpsError("invalid-argument", "Select a group.");
  }

  const { result, notifications } = await runLedgerTransaction((tx) =>
    createExpenseInTx({
      tx,
      actorUid: args.actorUid,
      input,
      source: args.source,
    }),
  );

  if (notifications.length > 0) {
    await dispatchWebPushNotifications(notifications);
  }
  return result;
}
