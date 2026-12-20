import {
  getDocsFromServer,
  type Query,
  type QueryDocumentSnapshot,
} from "firebase/firestore";

/** Safety cap to avoid runaway loops on abnormally dense windows. */
export const MAX_WINDOW_PAGES = 40;

/**
 * Reads all pages of a bounded Firestore query sequentially from the server
 * using `startAfter` until a page returns fewer than `pageSize` documents.
 */
export async function drainQueryPages(
  buildQuery: (cursor?: QueryDocumentSnapshot | null) => Query,
  pageSize: number,
  initialCursor?: QueryDocumentSnapshot | null,
  isCancelled?: () => boolean,
): Promise<{ docs: QueryDocumentSnapshot[]; truncated: boolean }> {
  const docs: QueryDocumentSnapshot[] = [];
  let cursor = initialCursor ?? null;
  for (let page = 0; page < MAX_WINDOW_PAGES; page++) {
    if (isCancelled?.()) return { docs, truncated: false };
    const snapshot = await getDocsFromServer(buildQuery(cursor));
    docs.push(...snapshot.docs);
    if (snapshot.size < pageSize) {
      return { docs, truncated: false };
    }
    cursor = snapshot.docs.at(-1) ?? null;
    if (!cursor) return { docs, truncated: false };
  }
  return { docs, truncated: true };
}
