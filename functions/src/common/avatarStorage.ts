import { randomBytes, randomUUID } from "node:crypto";
import { getReceiptBucket } from "../admin";

export type AvatarKind = "user" | "group" | "personal";

export function buildAvatarStoragePath(
  kind: AvatarKind,
  ownerId: string,
  ext: string = "jpg",
  version: string = randomBytes(8).toString("hex"),
): string {
  const folder = kind === "user" ? "users" : kind === "group" ? "groups" : "personal";
  return `avatars/${folder}/${ownerId}/${version}.${ext}`;
}

export function buildAvatarDownloadUrl(
  bucketName: string,
  storagePath: string,
  token: string,
): string {
  const encodedPath = encodeURIComponent(storagePath);
  const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  if (emulatorHost) {
    const base = emulatorHost.startsWith("http") ? emulatorHost : `http://${emulatorHost}`;
    return `${base.replace(/\/+$/, "")}/v0/b/${bucketName}/o/${encodedPath}?alt=media&token=${encodeURIComponent(token)}`;
  }
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodedPath}?alt=media&token=${encodeURIComponent(token)}`;
}

/**
 * Losslessly strips EXIF/APPn (0xE0–0xEF) and COM (0xFE) segments and any
 * trailing bytes after EOI (0xFFD9), avoiding generational loss from re-encoding.
 */
export function stripJpegMetadata(buffer: Buffer): Buffer | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }
  const chunks: Buffer[] = [buffer.subarray(0, 2)];
  let offset = 2;

  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) return null;
    const marker = buffer[offset]!;
    offset += 1;

    if (marker === 0xd9) {
      // End of Image — discard any trailing data.
      chunks.push(Buffer.from([0xff, 0xd9]));
      return Buffer.concat(chunks);
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(Buffer.from([0xff, marker]));
      continue;
    }
    if (offset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null;

    if (marker === 0xda) {
      // Start of Scan: copy header + entropy-coded data up to and including EOI.
      const eoiIndex = findJpegEoi(buffer, offset + segmentLength);
      if (eoiIndex === -1) return null;
      chunks.push(Buffer.from([0xff, 0xda]), buffer.subarray(offset, eoiIndex + 2));
      return Buffer.concat(chunks);
    }

    const isMetadataSegment = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadataSegment) {
      chunks.push(Buffer.from([0xff, marker]), buffer.subarray(offset, offset + segmentLength));
    }
    offset += segmentLength;
  }
  return null;
}

function findJpegEoi(buffer: Buffer, startOffset: number): number {
  for (let i = buffer.length - 2; i >= startOffset; i -= 1) {
    if (buffer[i] === 0xff && buffer[i + 1] === 0xd9) {
      return i;
    }
  }
  return -1;
}

export async function uploadAvatarBytes(args: {
  storagePath: string;
  bytes: Buffer;
  contentType?: string;
  bucket?: ReturnType<typeof getReceiptBucket>;
}): Promise<{ storagePath: string; downloadUrl: string }> {
  const bucket = args.bucket ?? getReceiptBucket();
  const token = randomUUID();
  const contentType = args.contentType ?? "image/jpeg";
  await bucket.file(args.storagePath).save(args.bytes, {
    contentType,
    resumable: false,
    metadata: {
      cacheControl: "public, max-age=31536000, immutable",
      metadata: {
        firebaseStorageDownloadTokens: token,
      },
    },
  });
  return {
    storagePath: args.storagePath,
    downloadUrl: buildAvatarDownloadUrl(bucket.name, args.storagePath, token),
  };
}

export async function deleteAvatarObject(
  storagePath: unknown,
  bucket?: ReturnType<typeof getReceiptBucket>,
): Promise<void> {
  if (typeof storagePath !== "string" || !storagePath.startsWith("avatars/")) {
    return;
  }
  const targetBucket = bucket ?? getReceiptBucket();
  await targetBucket
    .file(storagePath)
    .delete({ ignoreNotFound: true })
    .catch(() => undefined);
}
