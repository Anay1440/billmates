import * as fields from "../../common/mcpFields";
import { z } from "zod";
import { formatMinorUnits } from "@billmates/core";
import {
  expenseCommentSchema,
  expenseSchema,
  mcpAttachmentInputSchema,
  recurringExpenseSchema,
  receiptTargetSchema,
  type ExpenseCommentRecord,
  type ExpenseRecord,
} from "@billmates/schemas";
import { db } from "../../admin";
import { executeAddComment } from "../../api/comments";
import {
  fetchAuthorizedGroups,
  isGroupAllowed,
  loadAuthorizedGroup,
} from "../../common/mcpHelpers";
import { receiptErrorResult } from "../../common/receiptErrors";
import { registerAttachmentTools } from "./attachmentManagement";
import { resolveMcpAttachment } from "./receipts";

import {
  errResult,
  type McpToolContext,
} from "../../common/mcpTools";

export function registerCollaborationTools(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin; void mcpSource; void onRateLimit;

  // --- Phase 5: Receipts, Comments & Recurring Schedules ---
  async function authorizeExpenseRead(expenseId: string): Promise<
    | { ok: true; expense: ExpenseRecord; isActiveMember: boolean }
    | { ok: false; message: string }
  > {
    const expSnap = await db.collection("expenses").doc(expenseId).get();
    if (!expSnap.exists) return { ok: false, message: "Expense not found." };
    const expense = expenseSchema.parse(expSnap.data());
    if (expense.scopeType === "group") {
      if (!expense.groupId || !isGroupAllowed(grant, expense.groupId)) {
        return {
          ok: false,
          message: "This connection is not authorized to access that group.",
        };
      }
      const resolved = await loadAuthorizedGroup(grant, {
        groupId: expense.groupId,
      });
      if (!resolved.ok) return { ok: false, message: resolved.message };
      if (!resolved.isActiveMember && !expense.authorizedUids.includes(grant.uid)) {
        return { ok: false, message: "You do not have access to this expense." };
      }
      return { ok: true, expense, isActiveMember: resolved.isActiveMember };
    }
    if (grant.groupAccessMode === "selected") {
      return {
        ok: false,
        message:
          "Group-restricted connections cannot access personal or standalone expenses.",
      };
    }
    if (!expense.authorizedUids.includes(grant.uid)) {
      return { ok: false, message: "You do not have access to this expense." };
    }
    return { ok: true, expense, isActiveMember: false };
  }

  registerAttachmentTools(ctx, authorizeExpenseRead);
  server.registerTool(
    "add_attachment",
    {
      title: "Attach a receipt to an expense",
      description:
        "Attach one receipt to an existing expense using receiptId, inline dataBase64 or a trusted fileUrl. Send fileName and contentType alone for a signed-in upload link. A pending link still requires upload.",
      inputSchema: mcpAttachmentInputSchema.extend({
        expenseId: receiptTargetSchema.shape.expenseId,
      }),
      annotations: fields.fileWrite,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const auth = await authorizeExpenseRead(args.expenseId);
      if (!auth.ok) return errResult(auth.message);

      try {
        const resolved = await resolveMcpAttachment({
          actorUid: grant.uid,
          grantId: grant.grantId,
          origin,
          expenseId: args.expenseId,
          item: args,
          fallbackToPendingLink: false,
        });
        if (resolved.pendingUploadUrl) {
          return {
            content: [
              {
                type: "text",
                text: `Attachment pending for "${auth.expense.description}". Complete upload in BillMates: ${resolved.pendingUploadUrl}`,
              },
            ],
            structuredContent: {
              attachment: resolved.attachment,
              status: "pending",
              reason: resolved.reason,
              requiresUserAction: true,
              uploadUrl: resolved.pendingUploadUrl,
            },
          };
        }
        return {
          content: [
            {
              type: "text",
              text: `Attached receipt ${resolved.attachment.fileName} to "${auth.expense.description}".`,
            },
          ],
          structuredContent: {
            attachment: resolved.attachment,
            status: resolved.attachment.status,
            requiresUserAction: false,
          },
        };
      } catch (err) {
        return receiptErrorResult(err);
      }
    },
  );

  server.registerTool(
    "list_comments",
    {
      title: "List comments on an expense",
      description:
        "Read the first visible comments on an expense, oldest first, up to 50. Former members see only comments through departure.",
      inputSchema: z.object({
        expenseId: fields.expenseId,
        limit: z.number().int().min(1).max(50).default(30).describe("Maximum records to request before access filtering."),
      }),
      annotations: fields.read,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      const auth = await authorizeExpenseRead(args.expenseId);
      if (!auth.ok) return errResult(auth.message);

      const snap = auth.isActiveMember
        ? await db
            .collection("expenses")
            .doc(args.expenseId)
            .collection("comments")
            .orderBy("createdAt", "asc")
            .limit(args.limit)
            .get()
        : await db
            .collection("expenses")
            .doc(args.expenseId)
            .collection("comments")
            .where("authorizedUids", "array-contains", grant.uid)
            .orderBy("createdAt", "asc")
            .limit(args.limit)
            .get();

      const comments: ExpenseCommentRecord[] = snap.docs.map((d) =>
        expenseCommentSchema.parse(d.data()),
      );
      return {
        content: [
          {
            type: "text",
            text:
              comments.length === 0
                ? "No comments yet."
                : comments
                    .map((c) => `${c.authorName}: ${c.body}`)
                    .join("\n"),
          },
        ],
        structuredContent: { comments },
      };
    },
  );

  server.registerTool(
    "add_comment",
    {
      title: "Comment on an expense",
      description:
        "Post a comment as the signed-in user on an existing expense. The message is visible to people with access to the thread.",
      inputSchema: z.object({
        expenseId: fields.expenseId,
        body: z.string().trim().min(1).max(2000).describe("Text to publish to the expense thread."),
        retryKey: fields.retryKey,
      }),
      annotations: fields.append,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const auth = await authorizeExpenseRead(args.expenseId);
      if (!auth.ok) return errResult(auth.message);
      try {
        const comment = await executeAddComment({
          actorUid: grant.uid,
          rawInput: args,
        });
        return {
          content: [
            {
              type: "text",
              text: `Commented on "${auth.expense.description}": ${comment.body}`,
            },
          ],
          structuredContent: { comment },
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not add comment.",
        );
      }
    },
  );

  server.registerTool(
    "list_schedules",
    {
      title: "List recurring expense schedules",
      description:
        "Find recurring expenses by group or across allowed scopes. Returns schedule IDs, status and next occurrence dates, newest schedules first.",
      inputSchema: z.object({
        groupId: fields.groupId,
        limit: z.number().int().min(1).max(50).default(25).describe("Maximum records to request before access filtering."),
      }),
      annotations: fields.read,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      if (args.groupId && !isGroupAllowed(grant, args.groupId)) {
        return errResult("Connection is not authorized for that group.");
      }
      const allowedGroups = await fetchAuthorizedGroups(grant);
      const allowedSet = new Set(allowedGroups.map((g) => g.groupId));
      if (args.groupId && !allowedSet.has(args.groupId)) {
        return errResult("Group not found or not accessible.");
      }

      const snap = args.groupId
        ? await db
            .collection("recurringExpenses")
            .where("groupId", "==", args.groupId)
            .orderBy("createdAt", "desc")
            .limit(args.limit)
            .get()
        : await db
            .collection("recurringExpenses")
            .where("authorizedUids", "array-contains", grant.uid)
            .orderBy("createdAt", "desc")
            .limit(args.limit)
            .get();

      const schedules = snap.docs
        .map((d) => recurringExpenseSchema.parse(d.data()))
        .filter((s) =>
          s.scopeType === "group"
            ? s.groupId !== null && allowedSet.has(s.groupId)
            : grant.groupAccessMode === "all",
        );

      return {
        content: [
          {
            type: "text",
            text:
              schedules.length === 0
                ? "No recurring schedules."
                : schedules
                    .map(
                      (s) =>
                        `${s.description} (${s.scheduleId}) · ${formatMinorUnits(s.amountMinor, s.currency)} · ${s.frequency} · ${s.status}${s.nextOccurrenceDate ? ` · next ${s.nextOccurrenceDate}` : ""}`,
                    )
                    .join("\n"),
          },
        ],
        structuredContent: { schedules },
      };
    },
  );
}
