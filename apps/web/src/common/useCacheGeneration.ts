import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { cacheGeneration } from "../offline/db";

// Pause other open views until an explicit reload. An automatic restart could
// immediately download a just-cleared date filter or Activity window.
export function useCacheGeneration(uid: string, scope: string) {
  const [state, setState] = useState<{ uid: string; scope: string; initial: string; current: string }>();
  useEffect(() => {
    const update = (current: string) => setState(old =>
      old?.uid === uid && old.scope === scope ? { ...old, current } : { uid, scope, initial: current, current });
    const subscription = liveQuery(() => cacheGeneration(uid, scope)).subscribe({
      next: update, error: () => update(""),
    });
    return () => subscription.unsubscribe();
  }, [uid, scope]);
  if (state?.uid !== uid || state.scope !== scope) return {};
  if (state.initial === state.current) return { generation: state.current };
  return { reopen: () => setState({ ...state, initial: state.current }) };
}
