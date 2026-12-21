import type { Row } from "./historyStore";

type Listener = (row: Row) => void;
const listeners = new Map<string, Set<Listener>>();

// A backdated create may never enter the live query. Pass the confirmed
// result to the open view without opening another listener or marking it synced.
export function onLedgerCreate(uid: string, listener: Listener) {
  const set = listeners.get(uid) ?? new Set<Listener>();
  listeners.set(uid, set);
  set.add(listener);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(uid);
  };
}

export function notifyLedgerCreate(row: Row) {
  listeners.get(row.createdBy)?.forEach(listener => listener(row));
}
