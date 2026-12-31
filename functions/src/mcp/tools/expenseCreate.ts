import * as fields from "../../common/mcpFields";
import {
  mcpAttachmentInputSchema,
  type ExpenseAttachmentRecord,
} from "@billmates/schemas";
import { z } from "zod";
import { executeCreateExpense, RateLimitError } from "../../ledger/operations";
import { receiptFailure } from "../../common/receiptErrors";
import { sha256Hex } from "../../common/attachmentValidation";
import { resolveMcpAttachment } from "./receipts";
import { expenseDate, expenseToolInput } from "./expenseInput";
import { prepareExpense } from "./prepareExpense";
import { errResult, ledgerReceipt, type McpToolContext } from "../../common/mcpTools";

export function registerExpenseCreateTool(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;

  // --- Expense creation, update, deletion & history ---
  server.registerTool(
    "create_expense",
    {
      title: "Create expense",
      description:
        "Save one group, standalone or private personal expense. Provide amount or amountMinor unless itemized. Equal group splits default to all active members. For exact, percentage, weighted or itemized splits, set splitMethod and its matching breakdown. Use contributions for multiple payers and a unique retryKey per expense. Check attachmentResults separately and offer undo using operationId.",
      inputSchema: expenseToolInput.extend({
        expenseDate,
        attachments: z.array(mcpAttachmentInputSchema).max(5).optional().describe(
          "Up to five receipts. Prefer a receiptId from upload_receipt per file. Retry failures with add_attachment on the saved expense.",
        ),
      }),
      annotations: fields.fileWrite,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("This connection has read-only access (mcp:read) and cannot create expenses.");
      }

      if (grant.groupAccessMode === "selected" && args.scopeType !== "group") {
        return errResult(
          "This connection is restricted to selected groups and cannot create personal or standalone expenses.",
        );
      }

      const prepared = await prepareExpense(grant, args);
      if (!("input" in prepared)) return prepared;

      try {
        const result = await executeCreateExpense({
          actorUid: grant.uid,
          rawInput: {
            ...prepared.input,
            expenseDate: args.expenseDate,
          },
          source: mcpSource,
        });

        const attachedRecords: ExpenseAttachmentRecord[] = [];
        const pendingUploadLinks: Array<{
          attachmentId: string;
          fileName: string;
          uploadUrl: string;
        }> = [];
        const attachmentNotes: string[] = [];

        const attachmentResults: Array<{
          index: number;
          status: "ready" | "pending" | "failed";
          attachmentId?: string;
          fileName?: string;
          requiresUserAction: boolean;
          reason?: string;
          message?: string;
          uploadUrl?: string;
        }> = [];
        for (const [index, att] of (args.attachments ?? []).entries()) {
          try {
            const resolved = await resolveMcpAttachment({
              actorUid: grant.uid,
              grantId: grant.grantId,
              origin,
              expenseId: result.expense.expenseId,
              item: att.receiptId || att.uploadId ? att : {
                ...att, uploadId: sha256Hex(JSON.stringify([grant.grantId, prepared.input.retryKey, index])),
              },
              fallbackToPendingLink: true,
            });
            attachedRecords.push(resolved.attachment);
            attachmentResults.push({
              index,
              status: resolved.attachment.status,
              attachmentId: resolved.attachment.attachmentId,
              fileName: resolved.attachment.fileName,
              requiresUserAction: !!resolved.pendingUploadUrl,
              ...(resolved.pendingUploadUrl ? { reason: resolved.reason, uploadUrl: resolved.pendingUploadUrl } : {}),
            });
            if (resolved.pendingUploadUrl) {
              pendingUploadLinks.push({
                attachmentId: resolved.attachment.attachmentId,
                fileName: resolved.attachment.fileName,
                uploadUrl: resolved.pendingUploadUrl,
              });
            }
            attachmentNotes.push(resolved.note);
          } catch (attErr) {
            const failure = receiptFailure(attErr);
            attachmentResults.push({ index, status: "failed", ...failure, requiresUserAction: true });
            attachmentNotes.push(
              `Receipt ${index + 1} failed [${failure.reason}]: ${failure.message} Retry with add_attachment on this expense.`,
            );
          }
        }

        const textOut = [ledgerReceipt(result), ...attachmentNotes].join("\n");

        return {
          content: [{ type: "text", text: textOut }],
          structuredContent: {
            ...result,
            ...(attachmentResults.length > 0 ? { expenseSaved: true, attachmentResults, attachments: attachedRecords, pendingUploadLinks } : {}),
          },
        };
      } catch (err) {
        if (err instanceof RateLimitError) {
          onRateLimit(err);
          throw err;
        }
        return errResult(err instanceof Error ? err.message : "Could not save expense.");
      }
    },
  );
}
