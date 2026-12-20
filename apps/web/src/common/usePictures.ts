import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  collection,
  documentId,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { getServices } from "../firebase";

// Module-level cache and shared listeners so profile photos are fetched at most
// once per user per session instead of re-fetching on every tab or modal change.
// Listeners stay open so live photo updates and removals still arrive without reload.
const pictureCache = new Map<string, string | null>();
const subscribedUids = new Set<string>();
const seededUids = new Set<string>();
const unsubscribers: Array<() => void> = [];
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  for (const listener of listeners) listener();
}

function subscribeStore(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getVersion() {
  return version;
}

function setEntry(uid: string, url: string | null) {
  if (pictureCache.has(uid) && pictureCache.get(uid) === url) return false;
  pictureCache.set(uid, url);
  return true;
}

export function seedPictureCache(uid: string, avatarUrl: string | null) {
  seededUids.add(uid);
  if (setEntry(uid, avatarUrl)) emit();
}

export function clearPictureCache() {
  for (const stop of unsubscribers) stop();
  unsubscribers.length = 0;
  subscribedUids.clear();
  seededUids.clear();
  if (pictureCache.size > 0) {
    pictureCache.clear();
    emit();
  }
}

export function ensurePicturesSubscribed(uids: readonly string[]) {
  const missing = normalizeIds(uids).filter(
    (uid) => !subscribedUids.has(uid) && !seededUids.has(uid),
  );
  if (missing.length === 0) return;

  const { db } = getServices();
  for (let i = 0; i < missing.length; i += 30) {
    const batch = missing.slice(i, i + 30);
    for (const uid of batch) subscribedUids.add(uid);

    const profiles = query(
      collection(db, "profiles"),
      where(documentId(), "in", batch),
    );
    let active = true;
    const entry: { stop?: () => void } = {};
    const onNext = (snapshot: {
      docs: Array<{ id: string; get: (field: string) => unknown }>;
    }) => {
      if (!active) return;
      const present = new Set<string>();
      let changed = false;
      for (const docSnap of snapshot.docs) {
        present.add(docSnap.id);
        const url = docSnap.get("avatarUrl");
        if (setEntry(docSnap.id, typeof url === "string" ? url : null)) {
          changed = true;
        }
      }
      for (const uid of batch) {
        if (!present.has(uid) && setEntry(uid, null)) {
          changed = true;
        }
      }
      if (changed) emit();
    };
    const onError = () => {
      if (!active) return;
      active = false;
      // Allow retry on the next mount/request if the listener fails (e.g. offline).
      for (const uid of batch) subscribedUids.delete(uid);
      if (entry.stop) {
        entry.stop();
        const idx = unsubscribers.indexOf(entry.stop);
        if (idx >= 0) unsubscribers.splice(idx, 1);
      }
    };
    const unsub = onSnapshot(profiles, onNext, onError);
    entry.stop = unsub;
    if (active) unsubscribers.push(unsub);
    else unsub();
  }
}

export function readPictures(uids: readonly string[]) {
  const result = new Map<string, string>();
  for (const uid of uids) {
    const url = pictureCache.get(uid);
    if (typeof url === "string") result.set(uid, url);
  }
  return result;
}

function normalizeIds(ids: readonly (string | null)[]) {
  return [
    ...new Set(
      ids.filter(
        (id): id is string =>
          Boolean(id) &&
          !id!.includes("/") &&
          !id!.startsWith("guest_") &&
          !id!.startsWith("deleted_"),
      ),
    ),
  ].sort();
}

// Keep photos out of friendship snapshots and immutable expense history.
export function usePictures(ids: readonly (string | null)[]) {
  const key = JSON.stringify(normalizeIds(ids));
  const storeVersion = useSyncExternalStore(subscribeStore, getVersion);

  useEffect(() => {
    const uids: string[] = JSON.parse(key);
    ensurePicturesSubscribed(uids);
  }, [key]);

  return useMemo(() => {
    void storeVersion;
    const uids: string[] = JSON.parse(key);
    return readPictures(uids);
  }, [key, storeVersion]);
}
