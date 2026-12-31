import { z } from "zod";
import { scopeTypeSchema } from "./expenses";

export const expenseCommentSchema = z.object({
  commentId: z.string().min(1),
  expenseId: z.string().min(1),
  scopeType: scopeTypeSchema,
  groupId: z.string().nullable(),
  authorId: z.string().min(1),
  authorName: z.string().min(1),
  isDeletedAuthor: z.boolean().default(false),
  body: z.string().min(1).max(2000),
  authorizedUids: z.array(z.string().min(1)).min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ExpenseCommentRecord = z.infer<typeof expenseCommentSchema>;

export const addCommentInputSchema = z.object({
  expenseId: z.string().trim().min(1),
  body: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty")
    .max(2000, "Comment must be 2000 characters or fewer"),
  retryKey: z.string().trim().min(1).max(128).optional(),
});
export type AddCommentInput = z.infer<typeof addCommentInputSchema>;

export const ALLOWED_ATTACHMENT_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
] as const;

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export const attachmentContentTypeSchema = z.enum(
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
);
export type AttachmentContentType = z.infer<typeof attachmentContentTypeSchema>;

export const expenseAttachmentSchema = z.object({
  attachmentId: z.string().min(1),
  expenseId: z.string().min(1),
  scopeType: scopeTypeSchema,
  groupId: z.string().nullable(),
  storagePath: z.string().min(1),
  fileName: z.string().min(1).max(180),
  contentType: attachmentContentTypeSchema,
  sizeBytes: z.number().int().min(0).max(MAX_ATTACHMENT_BYTES),
  status: z.enum(["pending", "ready"]),
  uploadedBy: z.string().min(1),
  uploadedByName: z.string().min(1),
  isDeletedUploader: z.boolean().default(false),
  authorizedUids: z.array(z.string().min(1)).min(1),
  uploadId: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ExpenseAttachmentRecord = z.infer<typeof expenseAttachmentSchema>;

export const createAttachmentUploadInputSchema = z.object({
  expenseId: z.string().trim().min(1),
  fileName: z.string().trim().min(1).max(180),
  contentType: attachmentContentTypeSchema,
  sizeBytes: z
    .number()
    .int()
    .min(1, "File cannot be empty")
    .max(MAX_ATTACHMENT_BYTES, "File must be 10 MB or smaller")
    .optional(),
  uploadId: z.string().trim().min(1).max(128),
});
export type CreateAttachmentUploadInput = z.infer<
  typeof createAttachmentUploadInputSchema
>;

export const createAttachmentUploadResultSchema = z.object({
  attachment: expenseAttachmentSchema,
  uploadToken: z.string().min(1),
  uploadPath: z.string().min(1),
  replayed: z.boolean(),
});
export type CreateAttachmentUploadResult = z.infer<
  typeof createAttachmentUploadResultSchema
>;

export const deleteAttachmentInputSchema = z.object({
  expenseId: z.string().trim().min(1),
  attachmentId: z.string().trim().min(1),
});
export type DeleteAttachmentInput = z.infer<typeof deleteAttachmentInputSchema>;

export const stagedReceiptSchema = z.object({
  receiptId: z.string().min(1),
  uploadedBy: z.string().min(1),
  grantId: z.string().nullable(),
  storagePath: z.string().min(1),
  fileName: z.string().min(1).max(180),
  contentType: attachmentContentTypeSchema,
  sizeBytes: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES),
  status: z.enum(["ready", "attached"]),
  attachedExpenseId: z.string().nullable(),
  attachedAttachmentId: z.string().nullable(),
  uploadId: z.string().min(1),
  expiresAtMs: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type StagedReceiptRecord = z.infer<typeof stagedReceiptSchema>;

export const assistantFileSchema = z.object({
  download_url: z.string().url().describe("Original HTTPS download URL supplied by the client."),
  file_id: z.string().min(1).describe("Original file ID supplied by the client."),
  mime_type: z.string().optional().describe("Declared MIME type, if provided by the client."),
  file_name: z.string().optional().describe("Original file name, if available."),
});

export const receiptTargetSchema = z.object({
  expenseId: z.string().regex(/^[^/]+$/).describe("Expense ID from list_expenses or the saved expense."),
  attachmentId: z.string().regex(/^[^/]+$/).describe("Attachment ID from list_attachments, distinct from a staged receiptId."),
});

export const mcpAttachmentInputSchema = z.object({
  receiptId: z
    .string()
    .trim()
    .regex(/^[^/]+$/)
    .optional()
    .describe(
      "Receipt reference ID returned by upload_receipt. Use this to attach a previously uploaded image or PDF.",
    ),
  fileName: z.string().min(1).max(180).optional().describe("Required unless attaching by receiptId."),
  contentType: attachmentContentTypeSchema.optional().describe("Required for raw Base64, fileUrl or an upload link."),
  sizeBytes: z.number().int().min(1).optional().describe("Exact file size in bytes. Omit if unknown."),
  dataBase64: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Base64-encoded image or PDF bytes (or a data:<mime>;base64,... URL) to upload inline in one call.",
    ),
  fileUrl: z
    .string()
    .url()
    .optional()
    .describe(
      "Trusted assistant HTTPS file reference URL (if supported by the client).",
    ),
  uploadId: z.string().min(1).max(128).optional().describe("Reuse only when retrying the same upload."),
});
export type McpAttachmentInput = z.infer<typeof mcpAttachmentInputSchema>;

export const registerPushDeviceInputSchema = z.object({
  deviceId: z.string().trim().min(1).max(128),
  token: z.string().trim().min(1).max(4096),
  platform: z.enum(["web"]).default("web"),
  pushOptIn: z.boolean().default(true),
  refreshOnly: z.boolean().optional(),
});
export type RegisterPushDeviceInput = z.infer<
  typeof registerPushDeviceInputSchema
>;

export const unregisterPushDeviceInputSchema = z.object({
  deviceId: z.string().trim().min(1).max(128),
  disablePushOptIn: z.boolean().default(false),
});
export type UnregisterPushDeviceInput = z.infer<
  typeof unregisterPushDeviceInputSchema
>;

export const deleteAccountInputSchema = z.object({
  confirmationText: z
    .string()
    .trim()
    .refine((val) => val === "DELETE", {
      message: 'Type "DELETE" to confirm permanent account deletion.',
    }),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountInputSchema>;

export const deleteAccountResultSchema = z.object({
  deleted: z.literal(true),
  anonymizedParticipantId: z.string().min(1),
  deletedPersonalExpenses: z.number().int().min(0),
  anonymizedSharedRecords: z.number().int().min(0),
});
export type DeleteAccountResult = z.infer<typeof deleteAccountResultSchema>;
