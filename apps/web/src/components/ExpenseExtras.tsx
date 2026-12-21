import { computeOccurrenceDate, type RecurrenceFrequency } from "@billmates/core";
import { ExternalLink, Paperclip, Repeat, Trash2 } from "lucide-react";
import { IconButton } from "../common/ActionButton";
import { DatePicker, Select, SelectItem } from "../common/Controls";
import { Switch } from "../common/Switch";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpenseExtras({ model }: { model: AddExpenseSheetModel }) {
  const {
    editingExpense,
    editingSchedule,
    repeatEnabled,
    setRepeatEnabled,
    repeatFrequency,
    setRepeatFrequency,
    repeatFirstDate,
    setRepeatFirstDate,
    repeatEndDate,
    setRepeatEndDate,
    repeatTimeZone,
    setRepeatTimeZone,
    selectedFiles,
    setSelectedFiles,
    existingAttachments,
    deletingAttachmentId,
    attachmentError,
    receiptAuthorLabel,
    handleOpenAttachment,
    handleDeleteExistingAttachment,
    handleReceiptFilesPicked,
  } = model;
  return (
    <div className="space-y-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4">
      {!editingExpense || editingSchedule ? (
        <div className="space-y-3">
          {!editingSchedule ? (
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Repeat size={14} aria-hidden="true" />
                <span>Repeat expense</span>
              </span>
              <Switch
                aria-label="Repeat expense"
                checked={repeatEnabled}
                onCheckedChange={setRepeatEnabled}
              />
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Repeat size={14} aria-hidden="true" />
              <span>Repeat schedule</span>
            </div>
          )}
          {repeatEnabled || editingSchedule ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="repeat-frequency"
                  className="block text-xs font-medium text-[var(--bm-text-muted)]"
                >
                  Frequency
                </label>
                <Select
                  id="repeat-frequency"
                  value={repeatFrequency}
                  onValueChange={(next) => setRepeatFrequency(next as RecurrenceFrequency)}
                  className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3 py-2 text-xs"
                >
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="yearly">Yearly</SelectItem>
                </Select>
              </div>
              <div>
                <label
                  htmlFor="repeat-first-date"
                  className="block text-xs font-medium text-[var(--bm-text-muted)]"
                >
                  First date
                </label>
                {editingSchedule ? (
                  <input
                    id="repeat-first-date"
                    type="text"
                    readOnly
                    disabled
                    value={repeatFirstDate}
                    className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs text-[var(--bm-text-muted)]"
                  />
                ) : (
                  <DatePicker
                    id="repeat-first-date"
                    value={repeatFirstDate}
                    onValueChange={setRepeatFirstDate}
                    className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3 py-2 text-xs"
                  />
                )}
              </div>
              <div>
                <label
                  htmlFor="repeat-end-date"
                  className="block text-xs font-medium text-[var(--bm-text-muted)]"
                >
                  End date (optional)
                </label>
                <DatePicker
                  id="repeat-end-date"
                  optional
                  value={repeatEndDate}
                  onValueChange={setRepeatEndDate}
                  className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="repeat-timezone"
                  className="block text-xs font-medium text-[var(--bm-text-muted)]"
                >
                  Time zone
                </label>
                <input
                  autoComplete="off"
                  id="repeat-timezone"
                  type="search"
                  value={repeatTimeZone}
                  onChange={(e) => setRepeatTimeZone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2 text-xs text-[var(--bm-text-muted)]">
                {repeatFirstDate ? (
                  <span>
                    Next scheduled charge after start:{" "}
                    <strong>{computeOccurrenceDate(repeatFirstDate, repeatFrequency, 1)}</strong> (
                    {repeatTimeZone})
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {!editingSchedule ? (
      <div className="border-t border-[var(--bm-border)] pt-3 space-y-2.5">
        <label htmlFor="sheet-receipts" className="flex items-center gap-1.5 text-xs font-semibold">
          <Paperclip size={14} aria-hidden="true" />
          <span>Attach receipts (images or PDF, max 10 MB)</span>
        </label>
        {attachmentError ? (
          <p role="alert" className="text-xs text-[var(--bm-negative)]">
            {attachmentError}
          </p>
        ) : null}
        {existingAttachments.length > 0 || selectedFiles.length > 0 ? (
          <ul className="space-y-2">
            {existingAttachments.map((att) => (
              <li
                key={att.attachmentId}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold">{att.fileName}</div>
                  <div className="text-[var(--bm-text-muted)]">
                    {att.status === "pending"
                      ? "Attachment pending"
                      : `${Math.max(1, Math.round(att.sizeBytes / 1024))} KB · Uploaded by ${receiptAuthorLabel(att.uploadedBy, att.uploadedByName)}`}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {att.status === "ready" ? (
                    <button
                      type="button"
                      aria-label={`Open ${att.fileName}`}
                      title={`Open ${att.fileName}`}
                      onClick={() => void handleOpenAttachment(att)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--bm-accent)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                    >
                      <ExternalLink size={15} aria-hidden="true" />
                    </button>
                  ) : null}
                  <IconButton
                    label={`Delete ${att.fileName}`}
                    icon={Trash2}
                    size={15}
                    variant="danger"
                    loading={deletingAttachmentId === att.attachmentId}
                    onClick={() => void handleDeleteExistingAttachment(att)}
                    className="h-8 w-8 rounded-lg border-transparent"
                  />
                </div>
              </li>
            ))}
            {selectedFiles.map((f) => (
              <li
                key={f.uploadId}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-elevated)] px-3.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold">{f.fileName}</div>
                  <div className="text-[var(--bm-text-muted)]">Will upload on save</div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${f.fileName}`}
                  title={`Remove ${f.fileName}`}
                  onClick={() =>
                    setSelectedFiles((prev) => prev.filter((item) => item.uploadId !== f.uploadId))
                  }
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--bm-negative)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <input
          id="sheet-receipts"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
          onChange={(e) => {
            void handleReceiptFilesPicked(e.target.files);
            e.target.value = "";
          }}
          className="block w-full text-xs text-[var(--bm-text-muted)] file:mr-3 file:rounded-xl file:border file:border-[var(--bm-border)] file:bg-[var(--bm-surface-elevated)] file:px-3 file:py-1.5 file:text-xs file:font-semibold"
        />
      </div>
      ) : null}
    </div>
  );
}
