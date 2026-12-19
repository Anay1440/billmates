import { createHash } from "node:crypto";
import { canonicalPairKey } from "@billmates/core";

export const DELETED_DISPLAY_NAME = "Deleted user";
export const RECENT_SIGN_IN_MAX_AGE_SECONDS = 300;

export function buildDeletedParticipantId(uid: string): string {
  const digest = createHash("sha256").update(`billmates_deleted_v1:${uid}`).digest("hex").slice(0, 12);
  return `deleted_${digest}`;
}

export function remapId(value: string, uid: string, anonId: string): string {
  return value === uid ? anonId : value;
}

export function remapIdList(values: unknown, uid: string, anonId: string): string[] {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(values.filter((v): v is string => typeof v === "string").map((v) => remapId(v, uid, anonId))),
  );
}

export function filterAuthorizedWithoutUid(values: unknown, anonId: string, uid: string): string[] {
  if (!Array.isArray(values)) return [anonId];
  const filtered = values.filter((v): v is string => typeof v === "string" && v !== uid);
  return filtered.length > 0 ? filtered : [anonId];
}

export function remapParticipants(raw: unknown, uid: string, anonId: string): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const p = entry as Record<string, unknown>;
    if (p.personId === uid) {
      return {
        ...p,
        personId: anonId,
        displayName: DELETED_DISPLAY_NAME,
      };
    }
    return p;
  });
}

export function remapPairAllocation(
  raw: Record<string, unknown>,
  uid: string,
  anonId: string,
): {
  pairKey: string;
  personLow: string;
  personHigh: string;
  deltaMinor: number;
  swapped: boolean;
} {
  const oldLow = String(raw.personLow);
  const oldHigh = String(raw.personHigh);
  const newA = remapId(oldLow, uid, anonId);
  const newB = remapId(oldHigh, uid, anonId);
  const { pairKey, personLow, personHigh } = canonicalPairKey(newA, newB);
  const swapped = personLow !== newA;
  const rawDelta = typeof raw.deltaMinor === "number" ? raw.deltaMinor : 0;
  return {
    pairKey,
    personLow,
    personHigh,
    deltaMinor: swapped ? -rawDelta : rawDelta,
    swapped,
  };
}

export function remapSplitDetails(
  raw: unknown,
  uid: string,
  anonId: string,
): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const details = { ...(raw as Record<string, unknown>) };
  if (Array.isArray(details.netAllocations))
    details.netAllocations = remapParticipants(details.netAllocations, uid, anonId);
  if (Array.isArray(details.participantIds)) {
    details.participantIds = remapIdList(details.participantIds, uid, anonId);
  }
  for (const key of ["exactShares", "percentageShares", "weightedShares"] as const) {
    if (Array.isArray(details[key])) {
      details[key] = (details[key] as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        personId: remapId(String(row.personId ?? ""), uid, anonId),
      }));
    }
  }
  if (Array.isArray(details.items)) {
    details.items = (details.items as Array<Record<string, unknown>>).map((item) => ({
      ...item,
      participantIds: remapIdList(item.participantIds, uid, anonId),
    }));
  }
  if (details.subtotals && typeof details.subtotals === "object") {
    const subs = { ...(details.subtotals as Record<string, unknown>) };
    if (uid in subs) {
      subs[anonId] = subs[uid];
      delete subs[uid];
    }
    details.subtotals = subs;
  }
  return details;
}

export async function deleteSubcollectionDocs(
  parentRef: FirebaseFirestore.DocumentReference,
  subName: string,
  onDoc?: (docSnap: FirebaseFirestore.QueryDocumentSnapshot) => Promise<void>,
): Promise<void> {
  const snap = await parentRef.collection(subName).get();
  for (const docSnap of snap.docs) {
    if (onDoc) await onDoc(docSnap);
    await docSnap.ref.delete();
  }
}

/**
 * Idempotent, retryable cleanup for an account already marked `accountStatus: "closing"`.
 * Deletes private data/credentials and anonymizes shared ledger records under `Deleted user`.
 */
