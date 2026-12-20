import {
  documentId,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type CollectionReference,
} from "firebase/firestore";
import type { DateWindow } from "../common/dateWindow";
import type { ActivityKey } from "./activityPages";

export const ACTIVITY_PAGE_SIZE = 25;

export const activitySizes = {
  expenses: ACTIVITY_PAGE_SIZE,
  settlements: ACTIVITY_PAGE_SIZE,
  importActivity: ACTIVITY_PAGE_SIZE,
};

export function activityQuery(
  source: CollectionReference,
  uid: string,
  name: keyof typeof activitySizes,
  window: DateWindow,
  after?: ActivityKey,
) {
  return query(
    source,
    where("authorizedUids", "array-contains", uid),
    ...(name === "importActivity"
      ? []
      : [where("sourceChannel", "in", ["web", "mcp"])]),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    where("createdAt", ">=", window.since),
    where("createdAt", "<", window.until),
    ...(after ? [startAfter(after.createdAt, after.id)] : []),
    limit(activitySizes[name]),
  );
}
