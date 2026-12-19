import { randomUUID } from "node:crypto";
import { z } from "zod";
import { formatMinorUnits } from "@billmates/core";
import {
  currencyCodeSchema,
  expenseRevisionSchema,
  expenseSchema,
  splitMethodSchema,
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
import { itemizedToolInput, resolveUpdateItemized } from "./resolveExpenseSplit";

import {
  errResult,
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
        "Edit an expense (requires expectedVersion). Supports equal, exact, percentage, weighted shares, and itemized bills. For expenses involving former group members, only descriptive fields (description, category, tags, expenseDate) may be changed.",
      inputSchema: z.object({
        expenseId: z.string().min(1),
        expectedVersion: z.number().int().min(1),
        description: z.string().min(1).max(160).optional(),
        amountMinor: z.number().int().min(1).optional(),
        currency: currencyCodeSchema.optional(),
        splitMethod: splitMethodSchema.optional(),
        payerId: z.string().optional(),
        participantIds: z.array(z.string().min(1)).optional(),
        exactShares: z
          .array(
            z.object({
              personId: z.string(),
              shareMinor: z.number().int().min(0),
            }),
          )
          .optional(),
        percentageShares: z
          .array(z.object({ personId: z.string(), percent: z.number() }))
          .optional(),
        weightedShares: z
          .array(z.object({ personId: z.string(), weight: z.number() }))
          .optional(),
        itemized: itemizedToolInput.optional(),
        category: z.string().min(1).max(40).optional(),
        tags: z.array(z.string().min(1).max(30)).max(10).optional(),
        expenseDate: z.string().optional(),
        retryKey: z.string().min(1).max(128).optional(),
      }),
      annotations: { readOnlyHint: false, idempotentHint: true },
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
          content: [{ type: "text", text: result.receiptText }],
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
        "Soft-delete an expense and reverse its balance impact (requires single-use BillMates approval).",
      inputSchema: z.object({
        expenseId: z.string().min(1),
        expectedVersion: z.number().int().min(1),
        approvalId: z.string().optional(),
        retryKey: z.string().min(1).max(128).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true },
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
          content: [{ type: "text", text: result.receiptText }],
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
        "Read up to 25 revisions. Continue with nextAfterVersion until null, even when a page has no visible entries.",
      inputSchema: z.object({
        expenseId: z.string().min(1),
        afterVersion: z.number().int().nonnegative().optional(),
      }),
      annotations: { readOnlyHint: true },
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
            text: revisions
              .map(
                (r) =>
                  `v${r.version} (${r.action}) · ${r.summary} · ${formatMinorUnits(r.after.totalMinor, r.after.currency)}`,
              )
              .join("\n"),
          },
        ],
        structuredContent: { expense, revisions, nextAfterVersion },
      };
    },
  );
}
