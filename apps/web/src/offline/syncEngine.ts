import type {
  CreateAttachmentUploadInput,
  CreateAttachmentUploadResult,
  CreateExpenseInput,
  ExpenseCommandResult,
} from "@billmates/schemas";
import { offlineDb, type PendingExpenseDraft } from "./db";

export interface SyncDependencies {
  readonly isCurrentUser: () => boolean;
  readonly uid: string;
  readonly getIdToken: () => Promise<string | null>;
  readonly createExpense: (input: CreateExpenseInput) => Promise<ExpenseCommandResult>;
  readonly createAttachmentUpload: (
    input: CreateAttachmentUploadInput,
  ) => Promise<CreateAttachmentUploadResult>;
}

const PERMANENT_ERROR_CODES = new Set([
  "permission-denied",
  "failed-precondition",
  "invalid-argument",
  "not-found",
  "already-exists",
  "unauthenticated",
]);

function extractFirebaseCode(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    const raw = String((err as { code?: unknown }).code ?? "");
    return raw.replace(/^functions\//, "");
  }
  return "";
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message.replace(/^Firebase:\s*/i, "");
  }
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message?: unknown }).message ?? "Sync failed");
  }
  return "Sync failed";
}

function computeBackoffMs(attempts: number, err: unknown): number {
  if (
    typeof err === "object" &&
    err !== null &&
    "details" in err &&
    typeof (err as { details?: { retryAfterSeconds?: unknown } }).details?.retryAfterSeconds === "number"
  ) {
    return (err as { details: { retryAfterSeconds: number } }).details.retryAfterSeconds * 1000;
  }
  return Math.min(60_000, 2000 * 2 ** Math.min(attempts, 5));
}

export async function uploadReceiptAttachmentBlob(args: {
  getIdToken: () => Promise<string | null>;
  createAttachmentUpload: (input: CreateAttachmentUploadInput) => Promise<CreateAttachmentUploadResult>;
  expenseId: string;
  uploadId: string;
  fileName: string;
  contentType: CreateAttachmentUploadInput["contentType"];
  blob: Blob;
}): Promise<void> {
  const session = await args.createAttachmentUpload({
    expenseId: args.expenseId,
    fileName: args.fileName,
    contentType: args.contentType,
    sizeBytes: args.blob.size,
    uploadId: args.uploadId,
  });
  if (session.attachment.status === "ready") {
    return;
  }
  const token = await args.getIdToken();
  if (!token) {
    throw new Error("Sign in required before uploading receipt.");
  }
  const body = await args.blob.arrayBuffer();
  const response = await fetch(`${session.uploadPath}?token=${encodeURIComponent(session.uploadToken)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": args.contentType,
    },
    body,
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    const err = new Error(errBody?.error || "Receipt upload failed.");
    if (response.status === 400 || response.status === 403 || response.status === 409) {
      (err as { code?: string }).code = "failed-precondition";
    }
    throw err;
  }
}

export async function requestBackgroundSync(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const syncMgr = (
      reg as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      }
    ).sync;
    if (syncMgr) {
      await syncMgr.register("billmates-sync");
    }
  } catch {
    // Background Sync is optional across browsers.
  }
}

// A tab can close after sending a command but before receiving its receipt.
// Reclaim abandoned claims with the same retry key, even after a reload.
export function canReplayDraft(
  item: Pick<PendingExpenseDraft, "status" | "nextRetryAtMs">,
  nowMs: number,
  force: boolean,
) {
  return item.status === "pending"
    ? force || item.nextRetryAtMs <= nowMs
    : item.status === "syncing" && item.nextRetryAtMs <= nowMs;
}
export async function syncPendingDraftsForUser(
  deps: SyncDependencies,
  forceAllPending = false,
): Promise<{ syncedCount: number; needsReviewCount: number }> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { syncedCount: 0, needsReviewCount: 0 };
  }

  const nowMs = Date.now();
  const candidates = await offlineDb.pendingExpenses.where("uid").equals(deps.uid).toArray();

  const due = candidates
    .filter((item) => canReplayDraft(item, nowMs, forceAllPending))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  let syncedCount = 0;
  let needsReviewCount = 0;

  for (const item of due) {
    // Re-verify ownership before every replay.
    if (item.uid !== deps.uid) continue;

    if (!deps.isCurrentUser()) break;
    const claimed = await offlineDb.transaction("rw", offlineDb.pendingExpenses, async () => {
      const current = await offlineDb.pendingExpenses.get(item.localId);
      if (!current || current.uid !== deps.uid || !canReplayDraft(current, Date.now(), forceAllPending))
        return false;
      await offlineDb.pendingExpenses.update(item.localId, {
        status: "syncing",
        nextRetryAtMs: Date.now() + 120_000,
      });
      return true;
    });
    if (!claimed) continue;
    if (!deps.isCurrentUser()) break;

    try {
      let confirmedExpenseId = item.confirmedExpenseId;
      if (!confirmedExpenseId) {
        const res = await deps.createExpense(item.payload);
        confirmedExpenseId = res.expense.expenseId;
        await offlineDb.pendingExpenses.update(item.localId, {
          confirmedExpenseId,
        });
      }

      const updatedAttachments = [...item.attachments];
      for (let i = 0; i < updatedAttachments.length; i += 1) {
        const att = updatedAttachments[i]!;
        if (att.status === "uploaded") continue;
        if (!deps.isCurrentUser()) return { syncedCount, needsReviewCount };
        await uploadReceiptAttachmentBlob({
          getIdToken: deps.getIdToken,
          createAttachmentUpload: deps.createAttachmentUpload,
          expenseId: confirmedExpenseId,
          uploadId: att.uploadId,
          fileName: att.fileName,
          contentType: att.contentType,
          blob: att.blob,
        });
        updatedAttachments[i] = { ...att, status: "uploaded" };
        await offlineDb.pendingExpenses.update(item.localId, {
          attachments: updatedAttachments,
        });
      }

      await offlineDb.pendingExpenses.delete(item.localId);
      syncedCount += 1;
    } catch (err) {
      const code = extractFirebaseCode(err);
      const message = extractErrorMessage(err);
      if (PERMANENT_ERROR_CODES.has(code)) {
        await offlineDb.pendingExpenses.update(item.localId, {
          status: "needs_review",
          attempts: item.attempts + 1,
          lastError: message,
        });
        needsReviewCount += 1;
      } else {
        const nextAttempts = item.attempts + 1;
        await offlineDb.pendingExpenses.update(item.localId, {
          status: "pending",
          attempts: nextAttempts,
          lastError: message,
          nextRetryAtMs: Date.now() + computeBackoffMs(nextAttempts, err),
        });
      }
    }
  }

  return { syncedCount, needsReviewCount };
}

export async function estimateStorageWarning(): Promise<string | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const est = await navigator.storage.estimate();
    if (est.quota && est.usage && est.usage / est.quota > 0.85) {
      return "Device storage is nearly full. Sync pending expenses or free up space.";
    }
  } catch {
    // Ignore unsupported estimate errors.
  }
  return null;
}

export type { PendingExpenseDraft };
