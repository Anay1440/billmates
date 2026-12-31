import * as fields from "../../common/mcpFields";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  assistantFileSchema,
  MAX_ATTACHMENT_BYTES,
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

import {
  ReceiptError,
  receiptErrorResult,
  type ReceiptFailure,
} from "../../common/receiptErrors";
import { describeUrlForLog, errorInfo, logger } from "../../common/logger";

export interface ResolvedMcpAttachment {
  attachment: ExpenseAttachmentRecord;
  pendingUploadUrl?: string;
  reason?: ReceiptFailure;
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

  let reason: ReceiptFailure = "FILE_CONTENT_NOT_PROVIDED";
  if (
    [item.receiptId, item.dataBase64, item.fileUrl].filter(Boolean).length > 1
  )
    throw new ReceiptError(
      "INVALID_ATTACHMENT_INPUT",
      "Provide only one receipt source.",
    );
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
      throw new ReceiptError(
        "INVALID_ATTACHMENT_INPUT",
        "Provide fileName when uploading dataBase64 directly.",
      );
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
      throw new ReceiptError(
        "INVALID_ATTACHMENT_INPUT",
        "Provide fileName and contentType when attaching via fileUrl.",
      );
    }
    const urlInfo = describeUrlForLog(item.fileUrl);
    logger.info("resolveMcpAttachment: attempting remote fileUrl", {
      actorUid,
      grantId,
      expenseId,
      url: urlInfo,
      host: urlInfo.host ?? null,
      hostname: urlInfo.hostname ?? null,
      contentType: item.contentType,
      fallbackToPendingLink: args.fallbackToPendingLink,
    });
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
      logger.warn("resolveMcpAttachment: remote fileUrl failed", {
        actorUid,
        grantId,
        expenseId,
        url: urlInfo,
        error: errorInfo(err),
        fallbackToPendingLink: args.fallbackToPendingLink,
      });
      if (!args.fallbackToPendingLink) {
        throw err;
      }
      if (!(err instanceof ReceiptError)) throw err;
      reason = err.reason;
    }
  }

  if (!item.fileName || !item.contentType) {
    throw new ReceiptError(
      "INVALID_ATTACHMENT_INPUT",
      "Provide receiptId (from upload_receipt), dataBase64 with fileName, or fileName and contentType.",
    );
  }

  if (item.sizeBytes && item.sizeBytes > MAX_ATTACHMENT_BYTES)
    throw new ReceiptError("FILE_TOO_LARGE", "Receipt exceeds 10 MB.");
  const session = await executeCreateAttachmentUpload({
    actorUid,
    rawInput: {
      expenseId,
      fileName: item.fileName,
      contentType: item.contentType,
      sizeBytes: item.sizeBytes,
      uploadId,
    },
  });
  if (session.attachment.status === "ready")
    return {
      attachment: session.attachment,
      note: "Already attached " + session.attachment.fileName,
    };
  const pendingUploadUrl = `${origin}/attach/${encodeURIComponent(expenseId)}/${encodeURIComponent(session.attachment.attachmentId)}?token=${encodeURIComponent(session.uploadToken)}`;
  return {
    attachment: session.attachment,
    pendingUploadUrl,
    reason,
    note: `Attachment pending [${reason}] (${session.attachment.fileName}): upload at ${pendingUploadUrl}`,
  };
}

export function registerReceiptUploadTool(ctx: McpToolContext): void {
  const { server, grant } = ctx;

  server.registerTool(
    "upload_receipt",
    {
      title: "Upload receipt image or PDF",
      description:
        "Stage one JPEG, PNG, WebP, GIF or PDF up to 10 MB. Prefer the original chat file, or use real dataBase64 with fileName. Never invent bytes or URLs. Pass receiptId to create_expense or add_attachment to finish attaching it.",
      _meta: { "openai/fileParams": ["file"] },
      inputSchema: z.object({
        file: assistantFileSchema.optional().describe("Original client-provided chat file. Use instead of dataBase64."),
        fileName: z
          .string()
          .trim()
          .min(1)
          .max(180)
          .optional()
          .describe(
            "Original or descriptive filename, e.g. dinner-receipt.jpg",
          ),
        contentType: attachmentContentTypeSchema
          .optional()
          .describe(
            "MIME type (image/jpeg, image/png, image/webp, image/gif, or application/pdf). Optional when dataBase64 is a data URL.",
          ),
        dataBase64: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Base64-encoded file bytes or a data:<mime>;base64,... data URL for the receipt image or PDF.",
          ),
        uploadId: z
          .string()
          .trim()
          .min(1)
          .max(128)
          .optional()
          .describe(
            "Optional idempotency key so retries return the same receiptId.",
          ),
      }),
      annotations: fields.fileWrite,
    },
    async (args) => {
      const fileUrlInfo = args.file?.download_url
        ? describeUrlForLog(args.file.download_url)
        : null;
      logger.info("mcp.upload_receipt: invoked", {
        uid: grant.uid,
        grantId: grant.grantId,
        clientName: grant.clientName,
        hasFile: Boolean(args.file),
        hasDataBase64: Boolean(args.dataBase64),
        fileName: args.fileName ?? args.file?.file_name ?? "receipt",
        contentType: args.contentType ?? args.file?.mime_type ?? null,
        uploadId: args.uploadId ?? null,
        fileUrl: fileUrlInfo,
        fileHost: fileUrlInfo?.host ?? null,
        fileHostname: fileUrlInfo?.hostname ?? null,
      });
      if (!grant.scopes.includes("mcp:write")) {
        logger.warn("mcp.upload_receipt: denied missing mcp:write scope", {
          uid: grant.uid,
          grantId: grant.grantId,
        });
        return errResult("Connection lacks mcp:write permission.");
      }
      try {
        if (!args.file && !args.dataBase64)
          throw new ReceiptError(
            "FILE_CONTENT_NOT_PROVIDED",
            "Provide the chat file or actual base64 bytes.",
          );
        if (
          (args.file && args.dataBase64) ||
          (args.dataBase64 && !args.fileName)
        )
          throw new ReceiptError(
            "INVALID_ATTACHMENT_INPUT",
            "Provide file alone or dataBase64 with fileName.",
          );
        if (
          args.file?.mime_type &&
          args.contentType &&
          args.contentType !== args.file.mime_type
        )
          throw new ReceiptError(
            "INVALID_FILE_FORMAT",
            "Conflicting receipt types.",
          );
        const { receipt, replayed } = await executeStageReceipt({
          actorUid: grant.uid,
          grantId: grant.grantId,
          fileName: args.fileName ?? args.file?.file_name ?? "receipt",
          fileUrl: args.file?.download_url,
          fileMimeType: args.file?.mime_type,
          contentType: args.contentType,
          dataBase64: args.dataBase64,
          uploadId: args.uploadId,
        });
        logger.info("mcp.upload_receipt: succeeded", {
          uid: grant.uid,
          grantId: grant.grantId,
          receiptId: receipt.receiptId,
          contentType: receipt.contentType,
          sizeBytes: receipt.sizeBytes,
          replayed,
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
        logger.warn("mcp.upload_receipt: failed", {
          uid: grant.uid,
          grantId: grant.grantId,
          fileUrl: fileUrlInfo,
          fileHost: fileUrlInfo?.host ?? null,
          error: errorInfo(err),
        });
        return receiptErrorResult(err);
      }
    },
  );
}
