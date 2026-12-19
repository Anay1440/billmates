import { HttpsError } from "firebase-functions/v2/https";

export type ReceiptFailure =
  | "FILE_CONTENT_NOT_PROVIDED"
  | "FILE_URL_NOT_TRUSTED"
  | "FILE_DOWNLOAD_FAILED"
  | "FILE_URL_EXPIRED"
  | "FILE_TOO_LARGE"
  | "INVALID_FILE_FORMAT"
  | "INVALID_ATTACHMENT_INPUT"
  | "RECEIPT_EXPIRED"
  | "RECEIPT_NOT_FOUND"
  | "ACCESS_DENIED"
  | "ATTACHMENT_FAILED";

export class ReceiptError extends HttpsError {
  constructor(
    readonly reason: ReceiptFailure,
    message: string,
  ) {
    super("invalid-argument", message);
  }
}

export function receiptFailure(error: unknown) {
  if (error instanceof ReceiptError)
    return { reason: error.reason, message: error.message };
  if (error instanceof HttpsError) {
    const reason: ReceiptFailure =
      error.code === "deadline-exceeded"
        ? "RECEIPT_EXPIRED"
        : error.code === "not-found"
          ? "RECEIPT_NOT_FOUND"
          : error.code === "permission-denied"
            ? "ACCESS_DENIED"
            : error.code === "invalid-argument"
              ? "INVALID_ATTACHMENT_INPUT"
              : "ATTACHMENT_FAILED";
    return { reason, message: error.message };
  }
  return {
    reason: "ATTACHMENT_FAILED" as const,
    message: "Could not save the receipt.",
  };
}

export function receiptErrorResult(error: unknown) {
  const { reason, message } = receiptFailure(error);
  return {
    isError: true,
    content: [{ type: "text" as const, text: reason + ": " + message }],
    structuredContent: {
      status: "failed",
      reason,
      message,
      requiresUserAction: true,
    },
  };
}
