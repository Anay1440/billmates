import { doc, onSnapshot } from "firebase/firestore";
import { getServices } from "../firebase";
import type { LedgerTarget } from "./ledgerQuery";

// Keep one pending wakeup even when the ledger is busy. A commit during a
// refresh must trigger another pass, never be acknowledged by the first one.
export function coalesce(run: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  function schedule(delay = 250) {
    if (timer || stopped) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!run()) schedule();
    }, delay);
  }
  return { schedule, stop() { stopped = true; clearTimeout(timer); } };
}

export async function retryHistory<T>(run: () => Promise<T>, closed: () => boolean) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const code = String((error as { code?: unknown })?.code).replace(/^functions\//, "");
      if (closed() || attempt >= 3 || !["unavailable", "deadline-exceeded", "aborted"].includes(code)) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
      if (closed()) return;
    }
  }
}

export function watchHistory(uid: string, target: LedgerTarget, wake: (token?: string) => void,
  fail: (error: unknown) => void) {
  // The group head would reveal post-departure activity to former members.
  if (target.kind === "group" && !target.active) {
    wake();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") wake();
    }, 60000);
    return () => clearInterval(timer);
  }
  const { db } = getServices();
  const ref = target.kind === "group" ? doc(db, "ledgerHeads", target.gid)
    : doc(db, "users", uid, "ledgerHeads", target.kind);
  return onSnapshot(ref, { includeMetadataChanges: true }, snapshot => {
    if (!snapshot.metadata.fromCache) wake(snapshot.data()?.token);
  }, fail);
}
