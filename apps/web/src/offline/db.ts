import Dexie, { type Table } from "dexie";
import type {
  AttachmentContentType,
  CreateExpenseInput,
  ScopeType,
} from "@billmates/schemas";

export interface CachedSnapshotRecord {
  readonly id: string; // `${uid}::${key}`
  readonly uid: string;
  readonly key: string;
  readonly data: unknown;
  readonly updatedAt: string;
}

export interface PendingAttachmentBlob {
  readonly uploadId: string;
  readonly fileName: string;
  readonly contentType: AttachmentContentType;
  readonly sizeBytes: number;
  readonly blob: Blob;
  readonly status: "pending" | "uploaded" | "failed";
}

export interface PendingExpenseDraft {
  readonly localId: string;
  readonly uid: string;
  readonly payload: CreateExpenseInput;
  readonly displaySummary: {
    readonly description: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly scopeType: ScopeType;
    readonly groupId: string | null;
    readonly groupName: string | null;
    readonly participantNames: string[];
    readonly provisionalNetMinor: number;
  };
  readonly attachments: PendingAttachmentBlob[];
  readonly status: "pending" | "syncing" | "needs_review";
  readonly attempts: number;
  readonly lastError: string | null;
  readonly nextRetryAtMs: number;
  readonly confirmedExpenseId: string | null;
  readonly createdAt: string;
}

class BillMatesOfflineDb extends Dexie {
  snapshots!: Table<CachedSnapshotRecord, string>;
  pendingExpenses!: Table<PendingExpenseDraft, string>;

  constructor() {
    super("billmates-offline-v1");
    this.version(1).stores({
      snapshots: "id, uid, key, updatedAt",
      pendingExpenses: "localId, uid, status, nextRetryAtMs, createdAt",
    });
  }
}

export const offlineDb = new BillMatesOfflineDb();

export async function saveUserSnapshot(
  uid: string,
  key: string,
  data: unknown,
): Promise<string> {
  const updatedAt = new Date().toISOString();
  await offlineDb.snapshots.put({
    id: `${uid}::${key}`,
    uid,
    key,
    data,
    updatedAt,
  });
  return updatedAt;
}

export async function loadUserSnapshot<T>(
  uid: string,
  key: string,
): Promise<{ data: T; updatedAt: string } | null> {
  const record = await offlineDb.snapshots.get(`${uid}::${key}`);
  if (!record || record.uid !== uid) return null;
  return {
    data: record.data as T,
    updatedAt: record.updatedAt,
  };
}

export async function getLatestSyncTimestamp(uid: string): Promise<string | null> {
  const rows = await offlineDb.snapshots.where("uid").equals(uid).toArray();
  let latest: string | null = null;
  for (const row of rows) {
    if (!latest || row.updatedAt > latest) {
      latest = row.updatedAt;
    }
  }
  return latest;
}

export async function listPendingDraftsForUser(
  uid: string,
): Promise<PendingExpenseDraft[]> {
  const rows = await offlineDb.pendingExpenses
    .where("uid")
    .equals(uid)
    .toArray();
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function clearOfflineDataForUser(uid: string): Promise<void> {
  await offlineDb.transaction(
    "rw",
    offlineDb.snapshots,
    offlineDb.pendingExpenses,
    async () => {
      await offlineDb.snapshots.where("uid").equals(uid).delete();
      await offlineDb.pendingExpenses.where("uid").equals(uid).delete();
    },
  );
}
