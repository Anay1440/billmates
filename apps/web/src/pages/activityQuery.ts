import {
  documentId,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type CollectionReference,
} from "firebase/firestore";
import type { ActivityKey } from "./activityPages";

export const activitySizes = {
  expenses: 10,
  settlements: 5,
  importActivity: 5,
};

export function activityQuery(
  source: CollectionReference,
  uid: string,
  name: keyof typeof activitySizes,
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
    ...(after ? [startAfter(after.createdAt, after.id)] : []),
    limit(activitySizes[name]),
  );
}
