import { randomBytes } from "node:crypto";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import sharp from "sharp";

const MAX_LONG_EDGE = 1800;
const WEBP_QUALITY = 80;
const MIN_SAVINGS_RATIO = 0.05; // Require >= 5% reduction before rewriting an object.
const COMPRESSIBLE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface ReceiptMigrationSummary {
  attachmentsScanned: number;
  attachmentsCompressed: number;
  attachmentsSkipped: number;
  attachmentsMissing: number;
  stagedScanned: number;
  stagedCompressed: number;
  bytesBefore: number;
  bytesAfter: number;
  bytesSaved: number;
  dryRun: boolean;
}

function replaceExt(fileName: string, ext: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? `${fileName.slice(0, dot)}${ext}` : `${fileName}${ext}`;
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
  if (process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
    return storage.bucket(`${projectId}.appspot.com`);
  }
  for (const name of [`${projectId}.firebasestorage.app`, `${projectId}.appspot.com`]) {
    const bucket = storage.bucket(name);
    const [exists] = await bucket.exists().catch(() => [false]);
    if (exists) return bucket;
  }
  return storage.bucket(`${projectId}.appspot.com`);
}

export async function compressReceiptBuffer(input: Buffer): Promise<{
  bytes: Buffer;
  contentType: "image/webp";
}> {
  const pipeline = sharp(input, { failOn: "none" })
    .rotate() // Apply EXIF orientation and strip EXIF metadata.
    .resize({
      width: MAX_LONG_EDGE,
      height: MAX_LONG_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: WEBP_QUALITY, effort: 4 });
  const bytes = await pipeline.toBuffer();
  return { bytes, contentType: "image/webp" };
}

export async function migrateReceiptsCompression(options: {
  db: FirebaseFirestore.Firestore;
  bucket: ReturnType<ReturnType<typeof getStorage>["bucket"]>;
  dryRun?: boolean;
}): Promise<ReceiptMigrationSummary> {
  const dryRun = options.dryRun === true;
  const summary: ReceiptMigrationSummary = {
    attachmentsScanned: 0,
    attachmentsCompressed: 0,
    attachmentsSkipped: 0,
    attachmentsMissing: 0,
    stagedScanned: 0,
    stagedCompressed: 0,
    bytesBefore: 0,
    bytesAfter: 0,
    bytesSaved: 0,
    dryRun,
  };

  async function processDoc(
    docSnap: FirebaseFirestore.QueryDocumentSnapshot,
    kind: "attachment" | "staged",
  ) {
    const data = docSnap.data();
    if (kind === "attachment") summary.attachmentsScanned += 1;
    else summary.stagedScanned += 1;

    const status = data.status;
    const contentType = typeof data.contentType === "string" ? data.contentType.toLowerCase() : "";
    const oldPath = typeof data.storagePath === "string" ? data.storagePath : "";
    if (status !== "ready" || !oldPath || !COMPRESSIBLE_TYPES.has(contentType)) {
      summary.attachmentsSkipped += 1;
      return;
    }

    let original: Buffer;
    try {
      const [downloaded] = await options.bucket.file(oldPath).download();
      original = downloaded;
    } catch {
      summary.attachmentsMissing += 1;
      return;
    }

    let compressed: { bytes: Buffer; contentType: "image/webp" };
    try {
      compressed = await compressReceiptBuffer(original);
    } catch {
      summary.attachmentsSkipped += 1;
      return;
    }

    const savingsRatio = (original.length - compressed.bytes.length) / Math.max(1, original.length);
    if (compressed.bytes.length >= original.length || savingsRatio < MIN_SAVINGS_RATIO) {
      summary.attachmentsSkipped += 1;
      summary.bytesBefore += original.length;
      summary.bytesAfter += original.length;
      return;
    }

    summary.bytesBefore += original.length;
    summary.bytesAfter += compressed.bytes.length;
    summary.bytesSaved += original.length - compressed.bytes.length;
    if (kind === "attachment") summary.attachmentsCompressed += 1;
    else summary.stagedCompressed += 1;

    if (dryRun) return;

    const newPath = `${oldPath.replace(/-[0-9a-f]{16,}$/i, "")}-${randomBytes(16).toString("hex")}`;
    await options.bucket.file(newPath).save(compressed.bytes, {
      contentType: compressed.contentType,
      resumable: false,
      metadata: {
        metadata: {
          migratedCompression: "webp-q80-1800",
          ...(typeof data.expenseId === "string" ? { expenseId: data.expenseId } : {}),
          ...(typeof data.attachmentId === "string" ? { attachmentId: data.attachmentId } : {}),
          ...(typeof data.uploadedBy === "string" ? { uploadedBy: data.uploadedBy } : {}),
        },
      },
    });

    const nextFileName =
      typeof data.fileName === "string" ? replaceExt(data.fileName, ".webp") : "receipt.webp";
    await docSnap.ref.update({
      storagePath: newPath,
      contentType: compressed.contentType,
      sizeBytes: compressed.bytes.length,
      fileName: nextFileName,
      updatedAt: new Date().toISOString(),
    });

    await options.bucket
      .file(oldPath)
      .delete({ ignoreNotFound: true })
      .catch(() => undefined);
  }

  const attachmentsSnap = await options.db.collectionGroup("attachments").get();
  for (const docSnap of attachmentsSnap.docs) {
    await processDoc(docSnap, "attachment");
  }

  const stagedSnap = await options.db.collection("stagedReceipts").get();
  for (const docSnap of stagedSnap.docs) {
    await processDoc(docSnap, "staged");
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
  const result = await migrateReceiptsCompression({ db, bucket, dryRun });
  console.log(JSON.stringify({ projectId, bucket: bucket.name, ...result }, null, 2));
}
