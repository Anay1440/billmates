import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  parseDecimalToMinorUnits,
  parseNonNegativeDecimalToMinorUnits,
} from "@billmates/core";
import { groupSummarySchema, type ExpenseCommandResult, type RecordSettlementResult } from "@billmates/schemas";
import type { ExpenseSource, RateLimitError } from "../ledger/operations";
import type { VerifiedMcpGrant } from "./oauthHelpers";

export interface McpToolContext {
  readonly server: McpServer;
  readonly grant: VerifiedMcpGrant;
  readonly origin: string;
  readonly mcpSource: ExpenseSource;
  readonly onRateLimit: (err: RateLimitError) => void;
}

// Keep thumbnail bytes out of assistant responses.
export const assistantGroup = groupSummarySchema.omit({ avatarUrl: true });

// Some hosts only forward text content. Keep follow-up IDs available there too.
export function ledgerReceipt(result: ExpenseCommandResult | RecordSettlementResult) {
  const target = "expense" in result
    ? `expenseId=${result.expense.expenseId} version=${result.expense.version}`
    : `settlementId=${result.settlement.settlementId}`;
  return `${result.receiptText}\n${target} operationId=${result.operationId}${result.replayed ? " (replayed)" : ""}`;
}

export function errResult(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

export function parseAmountField(
  amountMinor: number | undefined,
  amount: number | string | undefined,
  currency: string,
  allowZero = false,
): number | null {
  if (amountMinor !== undefined) {
    return Number.isSafeInteger(amountMinor) &&
      (allowZero ? amountMinor >= 0 : amountMinor >= 1)
      ? amountMinor
      : null;
  }
  if (amount !== undefined) {
    return allowZero
      ? parseNonNegativeDecimalToMinorUnits(amount, currency)
      : parseDecimalToMinorUnits(amount, currency);
  }
  return null;
}
