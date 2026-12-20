import {
  collection,
  getDocsFromServer,
  onSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import { activityQuery, activitySizes } from "./activityQuery";
import { useEffect, useRef, useState } from "react";
import { getServices } from "../firebase";
import { useOffline } from "../offline/OfflineContext";
import { loadUserSnapshot } from "../offline/db";
import {
  activityKey,
  cachedActivity,
  compareActivity,
  mergeActivityHead,
  type ActivityPage,
  type ActivityRecord,
} from "./activityPages";

const HISTORY_TTL = 5 * 60_000;

export function useActivitySource<T extends ActivityRecord>(
  uid: string,
  name: keyof typeof activitySizes,
  schema: { parse: (data: unknown) => T },
) {
  const { recordSnapshot, isOnline } = useOffline();
  const [page, setPage] = useState<ActivityPage<T>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [attempt, retry] = useState(0);
  const actions = useRef<{
    load: () => Promise<void>;
    replace: (row: T) => void;
  } | null>(null);

  useEffect(() => {
    let stopped = false;
    let pending = false;
    let current: ActivityPage<T> | undefined;
    const size = activitySizes[name];
    const key = "activity_" + name;
    const source = collection(getServices().db, name);
    const base = activityQuery(source, uid, name);
    const parse = (snapshot: QuerySnapshot) =>
      snapshot.docs.map((doc) => schema.parse(doc.data()));
    function publish(next: ActivityPage<T>) {
      current = next;
      setPage(next);
      void recordSnapshot(key, cachedActivity(next, size));
    }
    setReady(false);
    setError("");
    setBusy(false);
    const cache = loadUserSnapshot<ActivityPage<T> | T[]>(uid, key)
      .then((saved) => {
        if (stopped || !saved) return;
        // Earlier builds cached a flat array of expenses and repayments.
        const data = Array.isArray(saved.data)
          ? { rows: saved.data, more: saved.data.length >= size }
          : saved.data;
        const restored = {
          ...data,
          rows: data.rows.map((row) => schema.parse(row)),
        };
        setPage(restored);
        if (restored.historyAt && Date.now() - restored.historyAt < HISTORY_TTL)
          current = restored;
      })
      .catch(() => undefined);

    function unavailable() {
      if (stopped) return;
      setReady(false);
      setError("Could not refresh activity.");
    }
    const unsubscribe = onSnapshot(
      base,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.fromCache) return;
        void cache
          .then(() => {
            if (stopped) return;
            publish(mergeActivityHead(current, parse(snapshot), size));
            setReady(true);
          })
          .catch(unavailable);
      },
      unavailable,
    );

    actions.current = {
      async load() {
        const tail = current?.rows.at(-1);
        if (pending || !current?.more || !tail) return;
        const cursor = activityKey(tail);
        pending = true;
        setBusy(true);
        setError("");
        try {
          const snapshot = await getDocsFromServer(
            activityQuery(source, uid, name, cursor),
          );
          const last = current.rows.at(-1);
          if (
            stopped ||
            !last ||
            compareActivity(activityKey(last), cursor) !== 0
          )
            return;
          publish({
            rows: current.rows.concat(parse(snapshot)),
            more: snapshot.size === size,
            historyAt: current.historyAt ?? Date.now(),
          });
        } catch {
          if (!stopped) setError("Could not load older activity. Try again.");
        } finally {
          pending = false;
          if (!stopped) setBusy(false);
        }
      },
      replace(row) {
        if (!current) return;
        const id = activityKey(row).id;
        publish({
          ...current,
          rows: current.rows.map((item) =>
            activityKey(item).id === id ? row : item,
          ),
        });
      },
    };
    return () => {
      stopped = true;
      actions.current = null;
      unsubscribe();
    };
  }, [uid, name, schema, recordSnapshot, attempt]);

  const last = page?.rows.at(-1);
  return {
    name,
    busy,
    error,
    ready,
    loading: isOnline && !page && !error,
    rows: page?.rows ?? [],
    cursor: page?.more && last ? activityKey(last) : undefined,
    load: () => actions.current?.load(),
    replace: (row: T) => actions.current?.replace(row),
    retry: () => retry((n) => n + 1),
  };
}
