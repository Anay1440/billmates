import { offlineDb as db, type StoredHistory, type StoredEntry } from "../offline/db";

export type Row = StoredEntry["row"];
export const rowKey = (row: Row) => "expenseId" in row
  ? "expenses/" + row.expenseId : "settlements/" + row.settlementId;
export const rowDate = (row: Row) => "expenseDate" in row ? row.expenseDate : row.settlementDate;

export function historyStore(uid: string, target: string) {
  const key = JSON.stringify([uid, target]);
  const entryKey = (id: string) => JSON.stringify([key, id]);
  let revision: string | undefined;
  let previous = new Map<string, Row>();
  let queue = Promise.resolve();
  let cleared = false;
  const entries = () => db.entries.where("scope").equals(key);

  return {
    read: () => db.transaction("r", db.histories, db.entries, async () => {
      const meta = await db.histories.get(key);
      if (!meta || meta.uid !== uid) return;
      const rows = (await entries().toArray()).map(entry => entry.row);
      previous = new Map(rows.map(row => [rowKey(row), row]));
      revision = meta.revision;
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
      const next = new Map(rows.map(row => [rowKey(row), row]));
      const write = queue.then(async () => {
        if (cleared) return;
        const removed = [...previous.keys()].filter(id => !next.has(id)).map(entryKey);
        const changed: StoredEntry[] = [];
        for (const [id, row] of next) {
          if (previous.get(id) !== row) changed.push({ key: entryKey(id), uid, scope: key, row });
        }
        const token = crypto.randomUUID();
        const saved = await db.transaction("rw", db.histories, db.entries, async () => {
          if ((await db.histories.get(key))?.revision !== revision) return false;
          if (removed.length) await db.entries.bulkDelete(removed);
          if (changed.length) await db.entries.bulkPut(changed);
          await db.histories.put({ ...meta, key, uid, revision: token });
          return true;
        });
        if (saved) {
          previous = next;
          revision = token;
        }
      });
      queue = write.catch(() => undefined);
      return write;
    },
  };
}
