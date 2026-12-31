import Dexie, { type Table } from "dexie";
import type { AttachmentContentType, CreateExpenseInput, ScopeType } from "@billmates/schemas";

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

export interface StoredHistory {
  key: string;
  uid: string;
  revision: string;
  token?: string;
  rowCount?: number;
  usage?: import("../common/storageUsage").Usage;
  needsLookAhead?: boolean;
  range: import("../common/dateWindow").DateWindow;
  previous: import("../common/dateWindow").DateWindow[];
  extra: import("../common/dateWindow").DateWindow[];
  cursor: import("@billmates/schemas").LedgerCursor;
  next: { date: string; key: string } | null;
}

export interface StoredEntry {
  key: string;
  uid: string;
  scope: string;
  row: import("@billmates/schemas").ExpenseRecord | import("@billmates/schemas").SettlementRecord;
}

class BillMatesOfflineDb extends Dexie {
  unfinished!: Table<{ key: string; uid: string; data: unknown }, string>;
  historyEpochs!: Table<{ uid: string; epoch: string; cleared?: Record<string, string> }, string>;
  histories!: Table<StoredHistory, string>;
  entries!: Table<StoredEntry, string>;
  snapshots!: Table<CachedSnapshotRecord, string>;
  pendingExpenses!: Table<PendingExpenseDraft, string>;

  constructor() {
    super("billmates-offline-v1");
    this.version(1).stores({
      snapshots: "id, uid, key, updatedAt",
      pendingExpenses: "localId, uid, status, nextRetryAtMs, createdAt",
    });
    this.version(2).stores({
      snapshots: "id, uid, key, updatedAt, [uid+updatedAt]",
      histories: "key, uid",
      entries: "key, uid, scope",
    });
    this.version(3).stores({ historyEpochs: "uid" });
    this.version(4).stores({ unfinished: "key, uid" });
  }
}

export const offlineDb = new BillMatesOfflineDb();

export async function saveUserSnapshot(uid: string, key: string, data: unknown, generation?: string): Promise<string> {
  if (generation !== undefined) {
    return offlineDb.transaction("rw", offlineDb.historyEpochs, offlineDb.snapshots, async () => {
      if (await cacheGeneration(uid, "activity") !== generation) throw new Error("Activity cleared");
      return saveUserSnapshot(uid, key, data);
    });
  }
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

export async function cacheGeneration(uid: string, scope: string) {
  const state = await offlineDb.historyEpochs.get(uid);
  return state?.cleared?.[scope] ?? state?.epoch ?? "";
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
  const latest = await offlineDb.snapshots
    .where("[uid+updatedAt]")
    .between([uid, Dexie.minKey], [uid, Dexie.maxKey])
    .last();
  return latest?.updatedAt ?? null;
}

export async function listPendingDraftsForUser(uid: string): Promise<PendingExpenseDraft[]> {
  const rows = await offlineDb.pendingExpenses.where("uid").equals(uid).toArray();
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function clearOfflineDataForUser(uid: string, discardDrafts = true): Promise<void> {
  await offlineDb.transaction(
    "rw",
    [
      offlineDb.snapshots,
      offlineDb.pendingExpenses,
      offlineDb.histories,
      offlineDb.entries,
      offlineDb.historyEpochs,
      offlineDb.unfinished,
    ],
    async () => {
      await offlineDb.historyEpochs.put({ uid, epoch: crypto.randomUUID() });
      await offlineDb.histories.where("uid").equals(uid).delete();
      await offlineDb.entries.where("uid").equals(uid).delete();
      await offlineDb.unfinished.where("uid").equals(uid).delete();
      await offlineDb.snapshots.where("uid").equals(uid).delete();
      if (discardDrafts) await offlineDb.pendingExpenses.where("uid").equals(uid).delete();
    },
  );
}
