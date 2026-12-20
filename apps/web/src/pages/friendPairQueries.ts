import {
  pairBalanceRecordSchema,
  type PairBalanceRecord,
} from "@billmates/schemas";
import {
  and,
  onSnapshot,
  or,
  query,
  where,
  type CollectionReference,
  type FirestoreError,
  type QuerySnapshot,
} from "firebase/firestore";

export function friendPairQueries(
  pairs: CollectionReference,
  uid: string,
  claimedGuestIds: readonly string[],
) {
  const ids = [...new Set([uid, ...claimedGuestIds])];
  const queries = [];
  // Each identity can be on either side, consuming two of 30 disjunctions.
  for (let i = 0; i < ids.length; i += 15) {
    const batch = ids.slice(i, i + 15);
    queries.push(
      query(
        pairs,
        and(
          where("authorizedUids", "array-contains", uid),
          or(where("personLow", "in", batch), where("personHigh", "in", batch)),
        ),
      ),
    );
  }
  return queries;
}

export function subscribeFriendPairs(
  pairs: CollectionReference,
  uid: string,
  claimedGuestIds: readonly string[],
  receive: (rows: PairBalanceRecord[]) => void,
  fail: (error: FirestoreError) => void,
) {
  const identities = new Set([uid, ...claimedGuestIds]);
  const queries = friendPairQueries(pairs, uid, claimedGuestIds);
  const batches = new Map<number, PairBalanceRecord[]>();

  function read(snapshot: QuerySnapshot) {
    return snapshot.docs.flatMap((doc) => {
      const parsed = pairBalanceRecordSchema.safeParse(doc.data());
      if (!parsed.success) return [];
      const row = parsed.data;
      // Exclude transfers between two of the viewer's own identities.
      return identities.has(row.personLow) !== identities.has(row.personHigh)
        ? [row]
        : [];
    });
  }

  let stopped = false;
  let fallback: (() => void) | undefined;
  const subscriptions = queries.map((target, index) =>
    onSnapshot(
      target,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (
          stopped ||
          fallback ||
          (snapshot.metadata.fromCache && snapshot.empty)
        )
          return;
        batches.set(index, read(snapshot));
        if (batches.size === queries.length)
          receive([...batches.values()].flat());
      },
      (error) => {
        if (stopped || fallback) return;
        subscriptions.forEach((unsubscribe) => unsubscribe());
        if (error.code !== "failed-precondition") {
          fail(error);
          return;
        }
        // During index rollout use the previous authorized listener once for all batches.
        fallback = onSnapshot(
          query(pairs, where("authorizedUids", "array-contains", uid)),
          (snapshot) => {
            if (!snapshot.metadata.fromCache || !snapshot.empty)
              receive(read(snapshot));
          },
          fail,
        );
      },
    ),
  );
  return () => {
    stopped = true;
    subscriptions.forEach((unsubscribe) => unsubscribe());
    fallback?.();
  };
}
