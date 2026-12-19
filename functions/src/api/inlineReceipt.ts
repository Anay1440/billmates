import type {
  AttachmentContentType,
  ExpenseAttachmentRecord,
} from "@billmates/schemas";
import { decodeBase64Attachment } from "../common/attachmentValidation";
import { ReceiptError } from "../common/receiptErrors";
import {
  commitAttachmentBytes,
  executeCreateAttachmentUpload,
} from "./attachmentOps";

export async function ingestInlineBase64Attachment(args: {
  actorUid: string;
  expenseId: string;
  fileName: string;
  contentType?: AttachmentContentType;
  dataBase64: string;
  uploadId: string;
}): Promise<ExpenseAttachmentRecord> {
  const decoded = decodeBase64Attachment(args.dataBase64, args.contentType);
  if (!decoded.ok) {
    throw new ReceiptError(
      decoded.tooLarge ? "FILE_TOO_LARGE" : "INVALID_FILE_FORMAT",
      decoded.message,
    );
  }
  const session = await executeCreateAttachmentUpload({
    actorUid: args.actorUid,
    rawInput: {
      expenseId: args.expenseId,
      fileName: args.fileName,
      contentType: decoded.contentType,
      sizeBytes: decoded.bytes.length,
      uploadId: args.uploadId,
    },
  });
  if (session.attachment.status === "ready") {
    return session.attachment;
  }
  return commitAttachmentBytes({
    uid: args.actorUid,
    uploadToken: session.uploadToken,
    bytes: decoded.bytes,
    contentType: decoded.contentType,
  });
}
