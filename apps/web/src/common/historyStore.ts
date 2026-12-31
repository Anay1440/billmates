import { cachedHistorySchema, expenseSchema, settlementSchema } from "@billmates/schemas";
import { uncovered } from "./historyCoverage";
import { accountFor, newUsage } from "./storageUsage";
import { cacheGeneration, offlineDb as db, type StoredHistory, type StoredEntry } from "../offline/db";

type Coverage = Pick<StoredHistory, "range" | "previous" | "extra" | "token" | "cursor">;
export class HistoryConflict extends Error {
  constructor(readonly winner: StoredHistory) { super("Ledger cache changed"); }
}

export function recoverCoverage(local: Coverage, winner: Coverage) {
  const windows = [local.range, ...local.previous, ...local.extra].flatMap(w =>
    uncovered(w, [winner.range, ...winner.previous, ...winner.extra]));
  if (!windows.length && local.token === winner.token && (local.token ||
    winner.cursor.seconds > local.cursor.seconds ||
    (winner.cursor.seconds === local.cursor.seconds && winner.cursor.nanos >= local.cursor.nanos))) return;
  return { windows, since: local.range.since };
}

export type Row = StoredEntry["row"];
export const rowKey = (row: Row) => "expenseId" in row
  ? "expenses/" + row.expenseId : "settlements/" + row.settlementId;
export const rowDate = (row: Row) => "expenseDate" in row ? row.expenseDate : row.settlementDate;

export function historyStore(uid: string, target: string, generation: string) {
  const key = JSON.stringify([uid, target]);
  const entryKey = (id: string) => JSON.stringify([key, id]);
  let revision: string | undefined;
  let previous = new Map<string, Row>();
  let queue = Promise.resolve();
  let cleared = false;
  const entries = () => db.entries.where("scope").equals(key);

  return {
    read: (matches: (row: Row) => boolean) => db.transaction("r", db.historyEpochs, db.histories, db.entries, async () => {
      if (await cacheGeneration(uid, key) !== generation) throw new Error("Cache cleared");
      const meta = await db.histories.get(key);
      if (!meta || meta.uid !== uid) return;
      const records = await entries().toArray();
      revision = meta.revision;
      const rows = records.map(entry => entry.row);
      previous = new Map(records.map(entry => [entry.key, entry.row]));
      if (!cachedHistorySchema.safeParse(meta).success ||
          (meta.rowCount !== undefined && meta.rowCount !== rows.length) ||
          records.some(({ row, uid: owner, key: id }) => owner !== uid || !row ||
            !("expenseId" in row ? expenseSchema : settlementSchema).safeParse(row).success ||
            entryKey(rowKey(row)) !== id || !matches(row))) throw new Error("Incomplete ledger cache");
      return { meta, rows };
    }),
    clear: () => {
      cleared = true;
      return db.transaction("rw", db.histories, db.entries, async () => {
        await db.histories.delete(key);
        await entries().delete();
      });
    },
    save(meta: Omit<StoredHistory, "key" | "uid" | "revision">, rows: Row[]) {
      // Never advance a cursor past a failed write or overwrite a newer tab.
      const next = new Map(rows.map(row => [entryKey(rowKey(row)), row]));
      const write = queue.then(async () => {
        if (cleared) return;
        const removed = [...previous.keys()].filter(id => !next.has(id));
        const changed: StoredEntry[] = [];
        for (const [id, row] of next) {
          const old = previous.get(id);
          // Firestore emits fresh objects on reconnect even for unchanged
          // documents. Include non-versioned changes such as guest claims.
          if (old === row || (old && JSON.stringify(old) === JSON.stringify(row))) continue;
          changed.push({ key: id, uid, scope: key, row });
        }
        const token = crypto.randomUUID();
        await db.transaction("rw", db.historyEpochs, db.histories, db.entries, async () => {
          if (await cacheGeneration(uid, key) !== generation) throw new Error("Session cleared");
          const winner = await db.histories.get(key);
          if (winner?.revision !== revision) {
            if (winner) throw new HistoryConflict(winner);
            throw new Error("Cache was cleared");
          }
          let usage = newUsage();
          if (winner?.usage?.zone === usage.zone && winner.rowCount === previous.size) {
            usage = winner.usage;
            for (const id of removed) accountFor(usage, previous.get(id)!, -1);
            for (const entry of changed) {
              const old = previous.get(entry.key);
              if (old) accountFor(usage, old, -1);
              accountFor(usage, entry.row, 1);
            }
          } else {
            for (const row of rows) accountFor(usage, row, 1);
          }
          if (!winner) await entries().delete();
          if (removed.length) await db.entries.bulkDelete(removed);
          if (changed.length) await db.entries.bulkPut(changed);
          await db.histories.put({ ...meta, usage, rowCount: next.size, key, uid, revision: token });
        });
        previous = next;
        revision = token;
      });
      queue = write.catch(() => undefined);
      return write;
    },
  };
}
