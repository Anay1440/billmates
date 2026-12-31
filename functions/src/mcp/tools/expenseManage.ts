import * as fields from "../../common/mcpFields";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { formatMinorUnits } from "@billmates/core";
import {
  editExpenseInputSchema,
  expenseRevisionSchema,
  expenseSchema,
} from "@billmates/schemas";
import { db } from "../../admin";
import {
  executeDeleteExpense,
  executeEditExpense,
} from "../../ledger/operations";
import {
  isGroupAllowed,
  loadAuthorizedGroup,
  requestDestructiveApprovalResponse,
} from "../../common/mcpHelpers";
import { expenseDate, itemized as itemizedInput, splitHelp } from "./expenseInput";
import { resolveUpdateItemized } from "./resolveExpenseSplit";

import {
  errResult,
  ledgerReceipt,
  type McpToolContext,
} from "../../common/mcpTools";

export function registerExpenseManageTools(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin; void mcpSource; void onRateLimit;

  server.registerTool(
    "update_expense",
    {
      title: "Edit an expense",
      description:
        "Edit an expense using its current version as expectedVersion. Send changed fields and the full affected split or payer breakdown. For former-member or imported net entries, only description, category, tags and expenseDate can change.",
      inputSchema: editExpenseInputSchema.extend({
        expenseId: fields.expenseId,
        expectedVersion: fields.expectedVersion,
        ...fields.expenseChanges,
        payerId: editExpenseInputSchema.shape.payerId.describe("Person ID of the new sole payer."),
        participantIds: editExpenseInputSchema.shape.participantIds.describe("Full list of people sharing an equal split."),
        splitMethod: editExpenseInputSchema.shape.splitMethod.describe(splitHelp),
        contributions: editExpenseInputSchema.shape.contributions.describe(
          "For multiple payers provide every payment in minor units, summing to the new total.",
        ),
        exactShares: editExpenseInputSchema.shape.exactShares.describe("Shares in minor units summing to the total."),
        percentageShares: editExpenseInputSchema.shape.percentageShares.describe("Percentages summing to 100."),
        weightedShares: editExpenseInputSchema.shape.weightedShares.describe("Relative weights, e.g. 2 and 1."),
        itemized: itemizedInput,
        expenseDate,
        retryKey: fields.retryKey,
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const expSnap = await db.collection("expenses").doc(args.expenseId).get();
      if (!expSnap.exists) return errResult("Expense not found.");
      const expense = expenseSchema.parse(expSnap.data());
      if (expense.scopeType === "group") {
        if (!expense.groupId || !isGroupAllowed(grant, expense.groupId)) {
          return errResult(
            "This connection is not authorized to access that group.",
          );
        }
      } else if (grant.groupAccessMode === "selected") {
        return errResult(
          "Group-restricted connections cannot edit personal or standalone expenses.",
        );
      }

      let itemized;
      if (args.itemized) {
        const resolvedItemized = await resolveUpdateItemized({
          grant,
          expense,
          itemized: args.itemized,
          effectiveCurrency: args.currency ?? expense.currency,
        });
        if (!("ok" in resolvedItemized)) return resolvedItemized;
        itemized = resolvedItemized.itemized;
      }

      try {
        const result = await executeEditExpense({
          actorUid: grant.uid,
          rawInput: {
            ...args,
            itemized,
            retryKey: args.retryKey ?? randomUUID(),
          },
          source: mcpSource,
        });
        return {
          content: [{ type: "text", text: ledgerReceipt(result) }],
          structuredContent: result,
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not update expense.",
        );
      }
    },
  );

  server.registerTool(
    "delete_expense",
    {
      title: "Delete an expense",
      description:
        "Soft-delete an expense at its current version after BillMates approval. This reverses its balance effects and keeps revision history. Expenses involving former members cannot be deleted.",
      inputSchema: z.object({
        expenseId: fields.expenseId,
        expectedVersion: fields.expectedVersion,
        approvalId: fields.approvalId,
        retryKey: fields.retryKey,
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const expSnap = await db.collection("expenses").doc(args.expenseId).get();
      if (!expSnap.exists) return errResult("Expense not found.");
      const expense = expenseSchema.parse(expSnap.data());
      if (expense.scopeType === "group") {
        if (!expense.groupId || !isGroupAllowed(grant, expense.groupId)) {
          return errResult(
            "This connection is not authorized to access that group.",
          );
        }
        const resolved = await loadAuthorizedGroup(grant, {
          groupId: expense.groupId,
        });
        if (!resolved.ok || !resolved.isActiveMember) {
          return errResult("Only active group members can delete expenses.");
        }
        if (resolved.group.archived) {
          return errResult("This group is archived and read-only.");
        }
        const hasFormer = expense.participantIds.some((pid) =>
          resolved.allMembers.some(
            (m) => m.personId === pid && m.status === "former",
          ),
        );
        if (hasFormer) {
          return errResult(
            "Expenses involving a former member cannot be deleted.",
          );
        }
      } else if (grant.groupAccessMode === "selected") {
        return errResult(
          "Group-restricted connections cannot delete personal or standalone expenses.",
        );
      }

      if (expense.status === "deleted") {
        return errResult("This expense is already deleted.");
      }
      if (expense.version !== args.expectedVersion) {
        return errResult(
          `Expense is at version ${expense.version}. Refresh before deleting.`,
        );
      }

      if (!args.approvalId) {
        return requestDestructiveApprovalResponse({
          origin,
          grant,
          action: "delete_expense",
          targetId: expense.expenseId,
          expectedVersion: args.expectedVersion,
          params: {
            expenseId: expense.expenseId,
            expectedVersion: args.expectedVersion,
          },
          title: `Delete "${expense.description}" (${formatMinorUnits(expense.totalMinor, expense.currency)})`,
          consequences:
            "This soft-deletes the expense, preserves revision history, and reverses its net and bilateral balance impact.",
        });
      }

      try {
        const result = await executeDeleteExpense({
          actorUid: grant.uid,
          rawInput: {
            expenseId: args.expenseId,
            expectedVersion: args.expectedVersion,
            retryKey: args.retryKey ?? randomUUID(),
          },
          source: mcpSource,
          approvalId: args.approvalId,
        });
        return {
          content: [{ type: "text", text: ledgerReceipt(result) }],
          structuredContent: result,
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not delete expense.",
        );
      }
    },
  );

  server.registerTool(
    "get_expense_history",
    {
      title: "Get expense revision history",
      description:
        "Read the current expense and up to 25 revisions, oldest first. Pass nextAfterVersion as afterVersion until null, even after an empty page.",
      inputSchema: z.object({
        expenseId: fields.expenseId,
        afterVersion: z.number().int().nonnegative().optional().describe("Use nextAfterVersion from the preceding page. Omit for the first page."),
      }),
      annotations: fields.read,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      const expSnap = await db.collection("expenses").doc(args.expenseId).get();
      if (!expSnap.exists) return errResult("Expense not found.");
      const expense = expenseSchema.parse(expSnap.data());

      let isActiveMember = false;
      if (expense.scopeType === "group") {
        if (!expense.groupId || !isGroupAllowed(grant, expense.groupId)) {
          return errResult(
            "This connection is not authorized to access that group.",
          );
        }
        const resolved = await loadAuthorizedGroup(grant, {
          groupId: expense.groupId,
        });
        if (!resolved.ok) return errResult(resolved.message);
        isActiveMember = resolved.isActiveMember;
        if (!isActiveMember && !expense.authorizedUids.includes(grant.uid)) {
          return errResult("You do not have access to this expense.");
        }
      } else {
        if (grant.groupAccessMode === "selected") {
          return errResult(
            "Group-restricted connections cannot access personal or standalone expenses.",
          );
        }
        if (!expense.authorizedUids.includes(grant.uid)) {
          return errResult("You do not have access to this expense.");
        }
      }

      const revSnap = await expSnap.ref
        .collection("revisions")
        .orderBy("version", "asc")
        .startAfter(args.afterVersion ?? 0)
        .limit(26)
        .get();

      // Advance past filtered rows so restricted readers can always make progress.
      const page = revSnap.docs.slice(0, 25);
      const nextAfterVersion = revSnap.size > 25 ? page.at(-1)!.get("version") : null;
      const revisions = page
        .map((d) => expenseRevisionSchema.parse(d.data()))
        .filter((r) => {
          if (isActiveMember) return true;
          if (r.authorizedUids) return r.authorizedUids.includes(grant.uid);
          return expense.authorizedUids.includes(grant.uid);
        });

      return {
        content: [
          {
            type: "text",
            text: [
              `expenseId=${expense.expenseId} version=${expense.version} status=${expense.status}`,
              ...revisions.map(
                (r) =>
                  `v${r.version} (${r.action}) · ${r.summary} · ${formatMinorUnits(r.after.totalMinor, r.after.currency)}`,
              ),
              `nextAfterVersion=${nextAfterVersion}`,
            ].join("\n"),
          },
        ],
        structuredContent: { expense, revisions, nextAfterVersion },
      };
    },
  );
}
