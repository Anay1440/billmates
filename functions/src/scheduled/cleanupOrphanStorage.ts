import { db, getReceiptBucket } from "../admin";

const DAY_MS = 24 * 60 * 60 * 1000;
export const ORPHAN_GRACE_WINDOW_MS = DAY_MS;
const PAGE_SIZE = 200;

export type ParsedStorageObject =
  | { kind: "avatar_user"; ownerId: string }
  | { kind: "avatar_personal"; ownerId: string }
  | { kind: "avatar_group"; ownerId: string }
  | { kind: "receipt"; expenseId: string }
  | { kind: "staged_receipt"; uid: string; receiptId: string }
  | { kind: "unknown" };

export function parseStorageObjectPath(name: string): ParsedStorageObject {
  const userAvatar = /^avatars\/users\/([^/]+)\/[^/]+$/.exec(name);
  if (userAvatar) return { kind: "avatar_user", ownerId: userAvatar[1]! };

  const personalAvatar = /^avatars\/personal\/([^/]+)\/[^/]+$/.exec(name);
  if (personalAvatar) return { kind: "avatar_personal", ownerId: personalAvatar[1]! };

  const groupAvatar = /^avatars\/groups\/([^/]+)\/[^/]+$/.exec(name);
  if (groupAvatar) return { kind: "avatar_group", ownerId: groupAvatar[1]! };

  const receipt = /^receipts\/([^/]+)\/[^/]+$/.exec(name);
  if (receipt) return { kind: "receipt", expenseId: receipt[1]! };

  const staged = /^stagedReceipts\/([^/]+)\/(rcpt_[a-f0-9]+)-[^/]+$/.exec(name);
  if (staged) return { kind: "staged_receipt", uid: staged[1]!, receiptId: staged[2]! };

  return { kind: "unknown" };
}

export function isOlderThanGraceWindow(
  timeCreated: string | undefined,
  nowMs: number,
  graceMs: number = ORPHAN_GRACE_WINDOW_MS,
): boolean {
  if (!timeCreated) return false;
  const createdMs = Date.parse(timeCreated);
  if (!Number.isFinite(createdMs)) return false;
  return nowMs - createdMs >= graceMs;
}

export async function isReferencedObject(name: string, nowMs: number): Promise<boolean> {
  const parsed = parseStorageObjectPath(name);
  switch (parsed.kind) {
    case "avatar_user": {
      const snap = await db.collection("users").doc(parsed.ownerId).get();
      return snap.exists && snap.get("avatarStoragePath") === name;
    }
    case "avatar_personal": {
      const snap = await db.collection("users").doc(parsed.ownerId).get();
      return snap.exists && snap.get("personalGroupAvatarStoragePath") === name;
    }
    case "avatar_group": {
      const snap = await db.collection("groups").doc(parsed.ownerId).get();
      // Older group edits could strip the path while preserving the live download URL.
      const url = snap.get("avatarUrl");
      return snap.get("avatarStoragePath") === name ||
        (typeof url === "string" && url.includes("/o/" + encodeURIComponent(name) + "?"));
    }
    case "receipt": {
      const snap = await db
        .collection("expenses")
        .doc(parsed.expenseId)
        .collection("attachments")
        .where("storagePath", "==", name)
        .limit(1)
        .get();
      return !snap.empty;
    }
    case "staged_receipt": {
      const snap = await db.collection("stagedReceipts").doc(parsed.receiptId).get();
      if (!snap.exists) return false;
      const expiresAtMs = snap.get("expiresAtMs");
      return (
        snap.get("storagePath") === name &&
        typeof expiresAtMs === "number" &&
        expiresAtMs > nowMs
      );
    }
    case "unknown":
      // Never delete unrecognized paths automatically.
      return true;
  }
}

export interface OrphanStorageSummary {
  scannedObjects: number;
  deletedOrphans: number;
  nextPageToken: string | null;
}

export async function cleanupOrphanStorage(
  pageToken: string | null,
  nowMs: number = Date.now(),
): Promise<OrphanStorageSummary> {
  const bucket = getReceiptBucket();
  const [files, , apiResponse] = await bucket.getFiles({
    maxResults: PAGE_SIZE,
    ...(pageToken ? { pageToken } : {}),
    autoPaginate: false,
  });

  let deletedOrphans = 0;
  for (const file of files) {
    const metadata = file.metadata as { timeCreated?: string } | undefined;
    if (!isOlderThanGraceWindow(metadata?.timeCreated, nowMs)) continue;

    const referenced = await isReferencedObject(file.name, nowMs);
    if (!referenced) {
      await file.delete({ ignoreNotFound: true });
      deletedOrphans += 1;
    }
  }

  const nextToken =
    typeof (apiResponse as { nextPageToken?: unknown } | undefined)?.nextPageToken === "string"
      ? (apiResponse as { nextPageToken: string }).nextPageToken
      : null;

  return {
    scannedObjects: files.length,
    deletedOrphans,
    nextPageToken: nextToken,
  };
}
