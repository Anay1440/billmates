import {
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
} from "@billmates/schemas";
import {
  isTrustedRemoteFileUrl,
  verifyFileMagicBytes,
} from "../common/attachmentValidation";
import { ReceiptError } from "../common/receiptErrors";

export async function fetchReceipt(fileUrl: string, declaredType?: string) {
  if (!isTrustedRemoteFileUrl(fileUrl)) {
    throw new ReceiptError(
      "FILE_URL_NOT_TRUSTED",
      "Untrusted file source URL. Use a supported assistant file or the BillMates upload link.",
    );
  }
  try {
    const response = await fetch(fileUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 410)
        throw new ReceiptError(
          "FILE_URL_EXPIRED",
          "Request a fresh file reference.",
        );
      throw new ReceiptError(
        "FILE_DOWNLOAD_FAILED",
        "Cannot download receipt. Request a fresh file reference.",
      );
    }
    const reader = response.body?.getReader();
    if (!reader)
      throw new ReceiptError("INVALID_FILE_FORMAT", "Empty receipt.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ATTACHMENT_BYTES) {
        await reader.cancel();
        throw new ReceiptError("FILE_TOO_LARGE", "Receipt exceeds 10 MB.");
      }
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    const contentType = ALLOWED_ATTACHMENT_CONTENT_TYPES.find((type) =>
      verifyFileMagicBytes(bytes, type),
    );
    if (
      !contentType ||
      (declaredType !== undefined && declaredType !== contentType)
    ) {
      throw new ReceiptError(
        "INVALID_FILE_FORMAT",
        "Receipt bytes do not match an allowed image or PDF type.",
      );
    }
    return { bytes, contentType };
  } catch (error) {
    if (error instanceof ReceiptError) throw error;
    throw new ReceiptError(
      "FILE_DOWNLOAD_FAILED",
      "Unable to retrieve the receipt. Request a fresh file reference.",
    );
  }
}
