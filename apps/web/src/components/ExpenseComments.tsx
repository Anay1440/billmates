import { ExternalLink, Trash2 } from "lucide-react";
import { IconButton } from "../common/ActionButton";
import type { ExpenseDetailModalModel } from "./useExpenseDetailModalModel";

export function ExpenseComments({ model }: { model: ExpenseDetailModalModel }) {
  const {
    attachments,
    attachmentError,
    openingAttachmentId,
    deletingAttachmentId,
    canModify,
    personLabel,
    handleOpenAttachment,
    handleDeleteAttachment,
  } = model;
  return (
    <>
      {attachmentError ? (
        <p role="alert" className="text-xs text-[var(--bm-negative)]">
          {attachmentError}
        </p>
      ) : null}
      {attachments.length === 0 ? (
        <p className="text-xs text-[var(--bm-text-muted)]">No receipts attached.</p>
      ) : (
        <ul className="space-y-2">
          {attachments.map((att) => (
            <li
              key={att.attachmentId}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold">{att.fileName}</div>
                <div className="text-[var(--bm-text-muted)]">
                  {att.status === "pending"
                    ? "Attachment pending"
                    : `${Math.max(1, Math.round(att.sizeBytes / 1024))} KB · Uploaded by ${personLabel(att.uploadedBy, att.uploadedByName)}`}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {att.status === "ready" ? (
                  <IconButton
                    label={`Open ${att.fileName}`}
                    icon={ExternalLink}
                    size={15}
                    loading={openingAttachmentId === att.attachmentId}
                    onClick={() => void handleOpenAttachment(att)}
                    className="h-8 w-8 rounded-lg border-transparent text-[var(--bm-accent)]"
                  />
                ) : null}
                {canModify ? (
                  <IconButton
                    label={`Delete ${att.fileName}`}
                    icon={Trash2}
                    size={15}
                    variant="danger"
                    loading={deletingAttachmentId === att.attachmentId}
                    onClick={() => void handleDeleteAttachment(att)}
                    className="h-8 w-8 rounded-lg border-transparent"
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
