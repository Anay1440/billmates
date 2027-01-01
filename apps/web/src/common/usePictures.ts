import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  collection,
  documentId,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { getServices } from "../firebase";
import { loadUserSnapshot, saveUserSnapshot } from "../offline/db";
import { PROFILE_PICTURES_SNAPSHOT_KEY } from "./avatarCache";

// Module-level cache and shared listeners so profile photos are fetched at most
// once per user per session instead of re-fetching on every tab or modal change.
// Listeners stay open so live photo updates and removals still arrive without reload.
// Cached URLs are also persisted in IndexedDB so avatars render on offline launches
// alongside Workbox's CacheFirst image cache.
const pictureCache = new Map<string, string | null>();
const subscribedUids = new Set<string>();
const seededUids = new Set<string>();
const liveUids = new Set<string>();
const unsubscribers: Array<() => void> = [];
const listeners = new Set<() => void>();
let version = 0;
let activeOwnerUid: string | null = null;
let hydratedOwnerUid: string | null = null;
let hydrateToken = 0;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  version += 1;
  for (const listener of listeners) listener();
}

function cancelPendingSave() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
}

function schedulePersist() {
  const ownerUid = activeOwnerUid;
  if (!ownerUid) return;
  cancelPendingSave();
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (activeOwnerUid !== ownerUid) return;
    const saved: Record<string, string> = {};
    for (const [uid, url] of pictureCache) {
      if (typeof url === "string" && !seededUids.has(uid)) {
        saved[uid] = url;
      }
    }
    void saveUserSnapshot(ownerUid, PROFILE_PICTURES_SNAPSHOT_KEY, saved).catch(() => undefined);
  }, 250);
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

export async function hydratePictureCache(uid: string): Promise<void> {
  if (!uid) return;
  activeOwnerUid = uid;
  if (hydratedOwnerUid === uid) return;
  hydratedOwnerUid = uid;
  const token = ++hydrateToken;
  const cached = await loadUserSnapshot<Record<string, unknown>>(
    uid,
    PROFILE_PICTURES_SNAPSHOT_KEY,
  ).catch(() => null);
  if (token !== hydrateToken || activeOwnerUid !== uid) return;
  const data = cached?.data;
  if (!data || typeof data !== "object") return;
  let changed = false;
  for (const [personUid, url] of Object.entries(data)) {
    if (typeof url === "string" && !liveUids.has(personUid) && !seededUids.has(personUid)) {
      if (setEntry(personUid, url)) changed = true;
    }
  }
  if (changed) emit();
}

export function resetPictureSnapshot() {
  cancelPendingSave();
  hydratedOwnerUid = null;
  hydrateToken += 1;
}

export function clearPictureCache() {
  cancelPendingSave();
  activeOwnerUid = null;
  hydratedOwnerUid = null;
  hydrateToken += 1;
  for (const stop of unsubscribers) stop();
  unsubscribers.length = 0;
  subscribedUids.clear();
  seededUids.clear();
  liveUids.clear();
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
        liveUids.add(docSnap.id);
        const url = docSnap.get("avatarUrl");
        if (setEntry(docSnap.id, typeof url === "string" ? url : null)) {
          changed = true;
        }
      }
      for (const uid of batch) {
        if (!present.has(uid)) {
          liveUids.add(uid);
          if (setEntry(uid, null)) {
            changed = true;
          }
        }
      }
      if (changed) {
        emit();
        schedulePersist();
      }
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
