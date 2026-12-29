import {
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  type ExpenseAttachmentRecord,
} from "@billmates/schemas";
import { createRetryKey } from "../common/retryKey";
import { formatFirebaseError } from "../context/AuthContext";
import { SelectedReceiptFile } from "../common/AddExpenseSheetShared";
import {
  compressReceiptFile,
  isCompressibleReceiptType,
  MAX_RAW_RECEIPT_IMAGE_BYTES,
} from "./receiptCompression";
import type { useExpensePeople } from "./useExpensePeople";

export function expenseReceiptHandlers(state: ReturnType<typeof useExpensePeople>) {
  const {
    firebaseUser,
    deleteAttachment,
    setAttachmentError,
    setDeletingAttachmentId,
    setError,
    setSelectedFiles,
  } = state;
  async function handleOpenAttachment(att: ExpenseAttachmentRecord) {
    if (!firebaseUser) return;
    setAttachmentError(null);
    try {
      const token = await firebaseUser.getIdToken();
      const response = await fetch(
        `/api/attachments/${encodeURIComponent(att.expenseId)}/${encodeURIComponent(att.attachmentId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!response.ok) {
        throw new Error("Could not open receipt.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setAttachmentError(formatFirebaseError(err));
    }
  }

  async function handleDeleteExistingAttachment(att: ExpenseAttachmentRecord) {
    setAttachmentError(null);
    setDeletingAttachmentId(att.attachmentId);
    try {
      await deleteAttachment({
        expenseId: att.expenseId,
        attachmentId: att.attachmentId,
      });
    } catch (err) {
      setAttachmentError(formatFirebaseError(err));
    } finally {
      setDeletingAttachmentId((prev) => (prev === att.attachmentId ? null : prev));
    }
  }

  async function handleReceiptFilesPicked(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const next: SelectedReceiptFile[] = [];
    for (const file of Array.from(fileList)) {
      if (!(ALLOWED_ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(file.type)) {
        setError(`Unsupported file "${file.name}". Use JPEG, PNG, WebP, GIF or PDF.`);
        return;
      }
      const compressible = isCompressibleReceiptType(file.type);
      const preLimit = compressible ? MAX_RAW_RECEIPT_IMAGE_BYTES : MAX_ATTACHMENT_BYTES;
      if (file.size > preLimit) {
        setError(
          compressible
            ? `"${file.name}" exceeds the 25 MB image limit.`
            : `"${file.name}" exceeds the 10 MB receipt limit.`,
        );
        return;
      }
      const processed = await compressReceiptFile(file);
      if (processed.blob.size > MAX_ATTACHMENT_BYTES) {
        setError(`"${file.name}" exceeds the 10 MB receipt limit.`);
        return;
      }
      next.push({
        uploadId: createRetryKey(),
        fileName: processed.fileName,
        contentType: processed.contentType,
        blob: processed.blob,
      });
    }
    setError(null);
    setSelectedFiles((prev) => [...prev, ...next].slice(0, 5));
  }

  return { handleOpenAttachment, handleDeleteExistingAttachment, handleReceiptFilesPicked };
}
