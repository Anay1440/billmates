import {
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
} from "@billmates/schemas";
import {
  isTrustedRemoteFileUrl,
  verifyFileMagicBytes,
} from "../common/attachmentValidation";
import { ReceiptError } from "../common/receiptErrors";
import { describeUrlForLog, logger } from "../common/logger";

export async function fetchReceipt(fileUrl: string, declaredType?: string) {
  const urlInfo = describeUrlForLog(fileUrl);
  logger.info("fetchReceipt: checking remote receipt URL", {
    url: urlInfo,
    host: urlInfo.host ?? null,
    hostname: urlInfo.hostname ?? null,
    declaredType: declaredType ?? null,
  });
  if (!isTrustedRemoteFileUrl(fileUrl)) {
    logger.warn("fetchReceipt: blocked untrusted file URL", {
      url: urlInfo,
      host: urlInfo.host ?? null,
      hostname: urlInfo.hostname ?? null,
    });
    throw new ReceiptError(
      "FILE_URL_NOT_TRUSTED",
      "Untrusted file source URL. Use a supported assistant file or the BillMates upload link.",
    );
  }
  try {
    logger.info("fetchReceipt: downloading remote receipt", {
      url: urlInfo,
      declaredType: declaredType ?? null,
    });
    const response = await fetch(fileUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      logger.warn("fetchReceipt: remote download returned non-OK status", {
        url: urlInfo,
        status: response.status,
      });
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
        logger.warn("fetchReceipt: file exceeds max size", {
          url: urlInfo,
          size,
          maxBytes: MAX_ATTACHMENT_BYTES,
        });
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
      logger.warn("fetchReceipt: invalid receipt format or type mismatch", {
        url: urlInfo,
        detectedType: contentType ?? null,
        declaredType: declaredType ?? null,
        sizeBytes: bytes.length,
      });
      throw new ReceiptError(
        "INVALID_FILE_FORMAT",
        "Receipt bytes do not match an allowed image or PDF type.",
      );
    }
    logger.info("fetchReceipt: downloaded and verified receipt", {
      url: urlInfo,
      contentType,
      sizeBytes: bytes.length,
    });
    return { bytes, contentType };
  } catch (error) {
    if (error instanceof ReceiptError) throw error;
    logger.error("fetchReceipt: download failed", {
      url: urlInfo,
      errorName: error instanceof Error ? error.name : typeof error,
      errorCode: (error as { code?: unknown } | null)?.code ?? null,
    });
    throw new ReceiptError(
      "FILE_DOWNLOAD_FAILED",
      "Unable to retrieve the receipt. Request a fresh file reference.",
    );
  }
}
