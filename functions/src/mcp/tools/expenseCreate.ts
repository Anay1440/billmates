import {
  currencyCodeSchema,
  mcpAttachmentInputSchema,
  splitMethodSchema,
  type ExpenseAttachmentRecord,
} from "@billmates/schemas";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../../admin";
import { executeCreateExpense, RateLimitError } from "../../ledger/operations";
import { loadAuthorizedGroup, loadStandaloneContacts, type NamedEntity } from "../../common/mcpHelpers";
import { receiptFailure } from "../../common/receiptErrors";
import { sha256Hex } from "../../common/attachmentValidation";
import { resolveMcpAttachment } from "./receipts";
import { resolveExpenseSplit } from "./resolveExpenseSplit";
import { errResult, type McpToolContext } from "../../common/mcpTools";
export const expenseToolInput = z.object({
  scopeType: z.enum(["group", "standalone", "personal"]).default("group"),
  groupId: z.string().optional(),
  groupName: z.string().optional(),
  description: z.string().min(1).max(160),
  amountMinor: z.number().int().min(1).optional(),
  amount: z.union([z.number().positive(), z.string().min(1)]).optional(),
  currency: currencyCodeSchema.optional(),
  splitMethod: splitMethodSchema.default("equal"),
  payerId: z.string().optional(),
  payerName: z.string().optional(),
  contributions: z
    .array(
      z.object({
        personId: z.string().optional(),
        name: z.string().optional(),
        paidMinor: z.number().int().min(0).optional(),
        amount: z.union([z.number().min(0), z.string().min(1)]).optional(),
      }),
    )
    .optional(),
  participantIds: z.array(z.string().min(1)).optional(),
  participantNames: z.array(z.string().min(1)).optional(),
  exactShares: z
    .array(
      z.object({
        personId: z.string().optional(),
        name: z.string().optional(),
        shareMinor: z.number().int().min(0).optional(),
        amount: z.union([z.number().min(0), z.string().min(1)]).optional(),
      }),
    )
    .optional(),
  percentageShares: z
    .array(
      z.object({
        personId: z.string().optional(),
        name: z.string().optional(),
        percent: z.number().min(0).max(100),
      }),
    )
    .optional(),
  weightedShares: z
    .array(
      z.object({
        personId: z.string().optional(),
        name: z.string().optional(),
        weight: z.number().min(0),
      }),
    )
    .optional(),
  itemized: z
    .object({
      items: z.array(
        z.object({
          description: z.string().optional(),
          amountMinor: z.number().int().min(0).optional(),
          amount: z.union([z.number().min(0), z.string().min(1)]).optional(),
          participantIds: z.array(z.string()).optional(),
          participantNames: z.array(z.string()).optional(),
        }),
      ),
      discountMinor: z.number().int().min(0).default(0),
      taxMinor: z.number().int().min(0).default(0),
      tipMinor: z.number().int().min(0).default(0),
    })
    .optional(),
  category: z.string().trim().min(1).max(40).default("General"),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  expenseDate: z.string().optional(),
  attachments: z.array(mcpAttachmentInputSchema).max(5).optional(),
  retryKey: z.string().min(1).max(128).optional(),
});

export function registerExpenseCreateTool(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin;
  void mcpSource;
  void onRateLimit;

  // --- Expense creation, update, deletion & history ---
  server.registerTool(
    "create_expense",
    {
      title: "Create expense",
      description:
        "Save an expense in a group, standalone with friends/guests, or as a private personal expense. Supports equal, exact, percentage, weighted shares, itemized bills, multiple payers, categories, tags, and receipt attachments (via receiptId from upload_receipt, inline dataBase64, trusted fileUrl, or pending upload link).",
      inputSchema: expenseToolInput,
      annotations: { readOnlyHint: false, idempotentHint: true },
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

      const userSnap = await db.collection("users").doc(grant.uid).get();
      const userCurrency = userSnap.data()?.defaultCurrency as string | undefined;

      let groupId: string | undefined;
      let groupCurrency: string | undefined;
      let peoplePool: NamedEntity[] = [];

      if (args.scopeType === "group") {
        const resolvedGroup = await loadAuthorizedGroup(grant, {
          groupId: args.groupId,
          groupName: args.groupName,
        });
        if (!resolvedGroup.ok) return errResult(resolvedGroup.message);
        if (!resolvedGroup.isActiveMember) {
          return errResult("Only active group members can create expenses.");
        }
        groupId = resolvedGroup.group.groupId;
        groupCurrency = resolvedGroup.group.defaultCurrency;
        peoplePool = resolvedGroup.activeMembers.map((m) => ({
          personId: m.personId,
          uid: m.uid,
          displayName: m.displayName,
          username: m.username,
        }));
      } else if (args.scopeType === "standalone") {
        const contacts = await loadStandaloneContacts(grant.uid);
        peoplePool = contacts.people;
      }

      const effectiveCurrency = args.currency ?? groupCurrency ?? userCurrency;
      if (!effectiveCurrency) {
        return errResult("Specify a currency for this expense.");
      }

      const split = resolveExpenseSplit({ grant, peoplePool, args, effectiveCurrency });
      if (!("ok" in split)) return split;
      const {
        amountMinor,
        payerId,
        contributions,
        participantIds,
        exactShares,
        percentageShares,
        weightedShares,
        itemized,
      } = split;

      const retryKey = args.retryKey ?? randomUUID();

      try {
        const result = await executeCreateExpense({
          actorUid: grant.uid,
          rawInput: {
            scopeType: args.scopeType,
            groupId,
            description: args.description,
            amountMinor: amountMinor ?? undefined,
            currency: effectiveCurrency,
            splitMethod: args.splitMethod,
            payerId,
            contributions,
            participantIds,
            exactShares,
            percentageShares,
            weightedShares,
            itemized,
            category: args.category,
            tags: args.tags,
            expenseDate: args.expenseDate,
            retryKey,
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
                ...att, uploadId: sha256Hex(JSON.stringify([grant.grantId, retryKey, index])),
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

        const textOut =
          attachmentNotes.length > 0
            ? `${result.receiptText}\n${attachmentNotes.join("\n")}`
            : result.receiptText;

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
