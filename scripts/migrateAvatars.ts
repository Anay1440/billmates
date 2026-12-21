import { createHash, randomUUID } from "node:crypto";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import {
  buildAvatarDownloadUrl,
  buildAvatarStoragePath,
  stripJpegMetadata,
  type AvatarKind,
} from "../functions/src/common/avatarStorage";

export interface AvatarMigrationSummary {
  usersScanned: number;
  usersMigrated: number;
  personalAvatarsMigrated: number;
  profilesScanned: number;
  profilesMigrated: number;
  groupsScanned: number;
  groupsMigrated: number;
  uploadedObjects: number;
  bytesMovedFromFirestore: number;
  bytesUploadedToStorage: number;
  dryRun: boolean;
}

function parseDataImageUrl(
  value: unknown,
): { contentType: string; ext: string; bytes: Buffer } | null {
  if (typeof value !== "string" || !value.startsWith("data:image/")) return null;
  const commaIdx = value.indexOf(",");
  if (commaIdx === -1) return null;
  const header = value.slice(5, commaIdx);
  if (!/;base64$/i.test(header)) return null;
  const contentType = header.slice(0, -";base64".length).trim().toLowerCase();
  const payload = value.slice(commaIdx + 1);
  if (!payload) return null;
  const rawBytes = Buffer.from(payload, "base64");
  if (rawBytes.length === 0) return null;
  const ext =
    contentType === "image/png"
      ? "png"
      : contentType === "image/webp"
        ? "webp"
        : "jpg";
  const bytes =
    contentType === "image/jpeg" ? stripJpegMetadata(rawBytes) ?? rawBytes : rawBytes;
  return { contentType, ext, bytes };
}

function parseArgs(argv: string[]) {
  let dryRun = false;
  let projectId =
    process.env.GCLOUD_PROJECT ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    "demo-billmates";
  let bucketName: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--project" && argv[i + 1]) {
      projectId = argv[i + 1]!;
      i += 1;
    } else if (arg === "--bucket" && argv[i + 1]) {
      bucketName = argv[i + 1]!;
      i += 1;
    }
  }
  return { dryRun, projectId, bucketName };
}

async function resolveDefaultBucket(projectId: string, explicitBucket?: string) {
  const storage = getStorage(getApps().length > 0 ? getApp() : initializeApp({ projectId }));
  if (explicitBucket) return storage.bucket(explicitBucket);
  const candidates = [
    `${projectId}.firebasestorage.app`,
    `${projectId}.appspot.com`,
  ];
  for (const name of candidates) {
    const bucket = storage.bucket(name);
    if (process.env.FIREBASE_STORAGE_EMULATOR_HOST) return storage.bucket(`${projectId}.appspot.com`);
    const [exists] = await bucket.exists().catch(() => [false]);
    if (exists) return bucket;
  }
  return storage.bucket(`${projectId}.appspot.com`);
}

export async function migrateAvatarsToStorage(options: {
  db: FirebaseFirestore.Firestore;
  bucket: ReturnType<ReturnType<typeof getStorage>["bucket"]>;
  dryRun?: boolean;
}): Promise<AvatarMigrationSummary> {
  const dryRun = options.dryRun === true;
  const summary: AvatarMigrationSummary = {
    usersScanned: 0,
    usersMigrated: 0,
    personalAvatarsMigrated: 0,
    profilesScanned: 0,
    profilesMigrated: 0,
    groupsScanned: 0,
    groupsMigrated: 0,
    uploadedObjects: 0,
    bytesMovedFromFirestore: 0,
    bytesUploadedToStorage: 0,
    dryRun,
  };

  const userAvatarUrls = new Map<string, { url: string; hash: string }>();

  async function uploadDataUrl(
    kind: AvatarKind,
    ownerId: string,
    parsed: { contentType: string; ext: string; bytes: Buffer },
  ): Promise<{ storagePath: string; downloadUrl: string; hash: string }> {
    const hash = createHash("sha256").update(parsed.bytes).digest("hex").slice(0, 16);
    const storagePath = buildAvatarStoragePath(kind, ownerId, parsed.ext, hash);
    if (dryRun) {
      summary.uploadedObjects += 1;
      summary.bytesUploadedToStorage += parsed.bytes.length;
      return {
        storagePath,
        downloadUrl: buildAvatarDownloadUrl(options.bucket.name, storagePath, "dry-run"),
        hash,
      };
    }
    const token = randomUUID();
    await options.bucket.file(storagePath).save(parsed.bytes, {
      contentType: parsed.contentType,
      resumable: false,
      metadata: {
        cacheControl: "public, max-age=31536000, immutable",
        metadata: {
          firebaseStorageDownloadTokens: token,
          migratedFrom: "firestore",
        },
      },
    });
    summary.uploadedObjects += 1;
    summary.bytesUploadedToStorage += parsed.bytes.length;
    return {
      storagePath,
      downloadUrl: buildAvatarDownloadUrl(options.bucket.name, storagePath, token),
      hash,
    };
  }

  // 1. Migrate users/{uid} (profile avatarUrl + personalGroupAvatarUrl)
  const usersSnap = await options.db.collection("users").get();
  for (const docSnap of usersSnap.docs) {
    summary.usersScanned += 1;
    const data = docSnap.data();
    const patch: Record<string, unknown> = {};

    const avatar = parseDataImageUrl(data.avatarUrl);
    if (avatar) {
      const uploaded = await uploadDataUrl("user", docSnap.id, avatar);
      patch.avatarUrl = uploaded.downloadUrl;
      patch.avatarStoragePath = uploaded.storagePath;
      userAvatarUrls.set(docSnap.id, { url: uploaded.downloadUrl, hash: uploaded.hash });
      summary.usersMigrated += 1;
      summary.bytesMovedFromFirestore += Buffer.byteLength(data.avatarUrl as string, "utf8");
    }

    const personal = parseDataImageUrl(data.personalGroupAvatarUrl);
    if (personal) {
      const uploaded = await uploadDataUrl("personal", docSnap.id, personal);
      patch.personalGroupAvatarUrl = uploaded.downloadUrl;
      patch.personalGroupAvatarStoragePath = uploaded.storagePath;
      summary.personalAvatarsMigrated += 1;
      summary.bytesMovedFromFirestore += Buffer.byteLength(
        data.personalGroupAvatarUrl as string,
        "utf8",
      );
    }

    if (!dryRun && Object.keys(patch).length > 0) {
      await docSnap.ref.update(patch);
    }
  }

  // 2. Migrate profiles/{uid} (reuse already uploaded user avatar URL when hash matches)
  const profilesSnap = await options.db.collection("profiles").get();
  for (const docSnap of profilesSnap.docs) {
    summary.profilesScanned += 1;
    const data = docSnap.data();
    const avatar = parseDataImageUrl(data.avatarUrl);
    if (!avatar) continue;

    const hash = createHash("sha256").update(avatar.bytes).digest("hex").slice(0, 16);
    const existing = userAvatarUrls.get(docSnap.id);
    const downloadUrl =
      existing && existing.hash === hash
        ? existing.url
        : (await uploadDataUrl("user", docSnap.id, avatar)).downloadUrl;

    summary.profilesMigrated += 1;
    summary.bytesMovedFromFirestore += Buffer.byteLength(data.avatarUrl as string, "utf8");
    if (!dryRun) {
      await docSnap.ref.update({ avatarUrl: downloadUrl });
    }
  }

  // 3. Migrate groups/{groupId}
  const groupsSnap = await options.db.collection("groups").get();
  for (const docSnap of groupsSnap.docs) {
    summary.groupsScanned += 1;
    const data = docSnap.data();
    const avatar = parseDataImageUrl(data.avatarUrl);
    if (!avatar) continue;

    const uploaded = await uploadDataUrl("group", docSnap.id, avatar);
    summary.groupsMigrated += 1;
    summary.bytesMovedFromFirestore += Buffer.byteLength(data.avatarUrl as string, "utf8");
    if (!dryRun) {
      await docSnap.ref.update({
        avatarUrl: uploaded.downloadUrl,
        avatarStoragePath: uploaded.storagePath,
      });
    }
  }

  return summary;
}

const isDirectRun =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop()!);

if (isDirectRun) {
  const { dryRun, projectId, bucketName } = parseArgs(process.argv.slice(2));
  const app = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  const db = getFirestore(app);
  const bucket = await resolveDefaultBucket(projectId, bucketName);
  const result = await migrateAvatarsToStorage({ db, bucket, dryRun });
  console.log(JSON.stringify({ projectId, bucket: bucket.name, ...result }, null, 2));
}
