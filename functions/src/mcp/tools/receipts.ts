import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  attachmentContentTypeSchema,
  type ExpenseAttachmentRecord,
  type McpAttachmentInput,
} from "@billmates/schemas";
import {
  attachStagedReceipt,
  executeCreateAttachmentUpload,
  executeStageReceipt,
  ingestInlineBase64Attachment,
  ingestTrustedFileReference,
} from "../../api/attachments";
import { errResult, type McpToolContext } from "../../common/mcpTools";

export interface ResolvedMcpAttachment {
  attachment: ExpenseAttachmentRecord;
  pendingUploadUrl?: string;
  note: string;
}

export async function resolveMcpAttachment(args: {
  actorUid: string;
  grantId: string;
  origin: string;
  expenseId: string;
  item: McpAttachmentInput;
  fallbackToPendingLink: boolean;
}): Promise<ResolvedMcpAttachment> {
  const { actorUid, grantId, origin, expenseId, item } = args;
  const uploadId = item.uploadId ?? randomUUID();

  if (item.receiptId) {
    const saved = await attachStagedReceipt({
      actorUid,
      grantId,
      expenseId,
      receiptId: item.receiptId,
      fileName: item.fileName,
      uploadId: item.uploadId,
    });
    return {
      attachment: saved,
      note: `Attached ${saved.fileName}`,
    };
  }

  if (item.dataBase64) {
    if (!item.fileName) {
      throw new Error("Provide fileName when uploading dataBase64 directly.");
    }
    const saved = await ingestInlineBase64Attachment({
      actorUid,
      expenseId,
      fileName: item.fileName,
      contentType: item.contentType,
      dataBase64: item.dataBase64,
      uploadId,
    });
    return {
      attachment: saved,
      note: `Attached ${saved.fileName}`,
    };
  }

  if (item.fileUrl) {
    if (!item.fileName || !item.contentType) {
      throw new Error(
        "Provide fileName and contentType when attaching via fileUrl.",
      );
    }
    try {
      const saved = await ingestTrustedFileReference({
        actorUid,
        expenseId,
        fileName: item.fileName,
        contentType: item.contentType,
        fileUrl: item.fileUrl,
        uploadId,
      });
      return {
        attachment: saved,
        note: `Attached ${saved.fileName}`,
      };
    } catch (err) {
      if (!args.fallbackToPendingLink) {
        throw err;
      }
      // Fall through to pending upload link below when creating an expense.
    }
  }

  if (!item.fileName || !item.contentType) {
    throw new Error(
      "Provide receiptId (from upload_receipt), dataBase64 with fileName, or fileName and contentType.",
    );
  }

  const session = await executeCreateAttachmentUpload({
    actorUid,
    rawInput: {
      expenseId,
      fileName: item.fileName,
      contentType: item.contentType,
      sizeBytes: item.sizeBytes ?? 1,
      uploadId,
    },
  });
  const pendingUploadUrl = `${origin}/attach/${encodeURIComponent(expenseId)}/${encodeURIComponent(session.attachment.attachmentId)}?token=${encodeURIComponent(session.uploadToken)}`;
  return {
    attachment: session.attachment,
    pendingUploadUrl,
    note: `Attachment pending (${session.attachment.fileName}): upload at ${pendingUploadUrl}`,
  };
}

export function registerReceiptUploadTool(ctx: McpToolContext): void {
  const { server, grant } = ctx;

  server.registerTool(
    "upload_receipt",
    {
      title: "Upload receipt image or PDF",
      description:
        "Upload a receipt image (JPEG, PNG, WebP, GIF) or PDF from chat (as base64 bytes or a data:<mime>;base64,... URL, max 10 MB) and receive a receiptId reference. Call this FIRST when a user attaches a receipt image/PDF in chat, then pass the returned receiptId in create_expense (attachments: [{ receiptId }]) or add_attachment (receiptId). You can also upload inline directly in create_expense or add_attachment via dataBase64.",
      inputSchema: z.object({
        fileName: z
          .string()
          .trim()
          .min(1)
          .max(180)
          .describe("Original or descriptive filename, e.g. dinner-receipt.jpg"),
        contentType: attachmentContentTypeSchema
          .optional()
          .describe(
            "MIME type (image/jpeg, image/png, image/webp, image/gif, or application/pdf). Optional when dataBase64 is a data URL.",
          ),
        dataBase64: z
          .string()
          .min(1)
          .describe(
            "Base64-encoded file bytes or a data:<mime>;base64,... data URL for the receipt image or PDF.",
          ),
        uploadId: z
          .string()
          .trim()
          .min(1)
          .max(128)
          .optional()
          .describe("Optional idempotency key so retries return the same receiptId."),
      }),
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      try {
        const { receipt, replayed } = await executeStageReceipt({
          actorUid: grant.uid,
          grantId: grant.grantId,
          fileName: args.fileName,
          contentType: args.contentType,
          dataBase64: args.dataBase64,
          uploadId: args.uploadId,
        });
        const expiresAt = new Date(receipt.expiresAtMs).toISOString();
        return {
          content: [
            {
              type: "text",
              text: `Uploaded receipt "${receipt.fileName}" (${receipt.contentType}, ${receipt.sizeBytes} bytes). receiptId: ${receipt.receiptId}. Pass this receiptId to create_expense (attachments: [{ receiptId: "${receipt.receiptId}" }]) or add_attachment (receiptId: "${receipt.receiptId}") to attach it.`,
            },
          ],
          structuredContent: {
            receiptId: receipt.receiptId,
            fileName: receipt.fileName,
            contentType: receipt.contentType,
            sizeBytes: receipt.sizeBytes,
            status: receipt.status,
            expiresAt,
            replayed,
          },
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not upload receipt.",
        );
      }
    },
  );
}
