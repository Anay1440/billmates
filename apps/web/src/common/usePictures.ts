import { useEffect, useState } from "react";
import {
  collection,
  documentId,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { getServices } from "../firebase";

// Subscribe only while the directory, split panel or detail is visible.
// Keep photos out of friendship snapshots and immutable expense history.
export function usePictures(ids: readonly (string | null)[]) {
  const key = JSON.stringify(
    [
      ...new Set(
        ids.filter(
          (id) =>
            id &&
            !id.includes("/") &&
            !id.startsWith("guest_") &&
            !id.startsWith("deleted_"),
        ),
      ),
    ].sort(),
  );
  const [pictures, setPictures] = useState(new Map<string, string>());
  useEffect(() => {
    const uids: string[] = JSON.parse(key);
    const unsubscribe: Array<() => void> = [];
    setPictures(new Map());
    for (let i = 0; i < uids.length; i += 30) {
      const batch = uids.slice(i, i + 30);
      const profiles = query(
        collection(getServices().db, "profiles"),
        where(documentId(), "in", batch),
      );
      unsubscribe.push(
        onSnapshot(profiles, (snapshot) => {
          setPictures((previous) => {
            const next = new Map(previous);
            for (const id of batch) next.delete(id);
            for (const doc of snapshot.docs) {
              const url = doc.get("avatarUrl");
              if (typeof url === "string") next.set(doc.id, url);
            }
            return next;
          });
        }),
      );
    }
    return () => unsubscribe.forEach((stop) => stop());
  }, [key]);
  return pictures;
}
