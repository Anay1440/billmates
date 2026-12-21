import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computeScaledDimensions,
  isCompressibleReceiptType,
  replaceFileExtension,
} from "../../apps/web/src/components/receiptCompression";
import {
  buildAvatarDownloadUrl,
  buildAvatarStoragePath,
  stripJpegMetadata,
} from "../../functions/src/common/avatarStorage";

describe("receiptCompression helpers", () => {
  it("identifies compressible receipt MIME types only", () => {
    expect(isCompressibleReceiptType("image/jpeg")).toBe(true);
    expect(isCompressibleReceiptType("image/png")).toBe(true);
    expect(isCompressibleReceiptType("image/webp")).toBe(true);
    expect(isCompressibleReceiptType("image/gif")).toBe(false);
    expect(isCompressibleReceiptType("application/pdf")).toBe(false);
  });

  it("scales only images larger than the max long edge while preserving aspect ratio", () => {
    expect(computeScaledDimensions(1200, 900, 1800)).toEqual({ width: 1200, height: 900 });
    expect(computeScaledDimensions(4000, 3000, 1800)).toEqual({ width: 1800, height: 1350 });
    expect(computeScaledDimensions(2400, 4800, 1800)).toEqual({ width: 900, height: 1800 });
  });

  it("replaces file extensions cleanly when changing format", () => {
    expect(replaceFileExtension("receipt.png", "image/webp")).toBe("receipt.webp");
    expect(replaceFileExtension("scan.long.jpeg", "image/webp")).toBe("scan.long.webp");
    expect(replaceFileExtension("noext", "image/jpeg")).toBe("noext.jpg");
  });
});

describe("avatarStorage helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds deterministic versioned storage paths by avatar kind", () => {
    expect(buildAvatarStoragePath("user", "u1", "jpg", "abc")).toBe("avatars/users/u1/abc.jpg");
    expect(buildAvatarStoragePath("group", "g1", "jpg", "def")).toBe("avatars/groups/g1/def.jpg");
    expect(buildAvatarStoragePath("personal", "u1", "jpg", "ghi")).toBe("avatars/personal/u1/ghi.jpg");
  });

  it("builds emulator and production download token URLs", () => {
    vi.stubEnv("FIREBASE_STORAGE_EMULATOR_HOST", "");
    expect(buildAvatarDownloadUrl("proj.firebasestorage.app", "avatars/users/u1/a.jpg", "tok-1")).toBe(
      "https://firebasestorage.googleapis.com/v0/b/proj.firebasestorage.app/o/avatars%2Fusers%2Fu1%2Fa.jpg?alt=media&token=tok-1",
    );

    vi.stubEnv("FIREBASE_STORAGE_EMULATOR_HOST", "127.0.0.1:9199");
    expect(buildAvatarDownloadUrl("demo-billmates.appspot.com", "avatars/users/u1/a.jpg", "tok-2")).toBe(
      "http://127.0.0.1:9199/v0/b/demo-billmates.appspot.com/o/avatars%2Fusers%2Fu1%2Fa.jpg?alt=media&token=tok-2",
    );
  });

  it("losslessly strips APPn/COM metadata and trailing bytes from JPEGs", async () => {
    const raw = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 200, b: 200 } },
    })
      .jpeg({ quality: 80 })
      .toBuffer();
    const exifPayload = Buffer.from("Exif\0\0SECRET_GPS");
    const app1 = Buffer.alloc(4 + exifPayload.length);
    app1[0] = 0xff;
    app1[1] = 0xe1;
    app1.writeUInt16BE(exifPayload.length + 2, 2);
    exifPayload.copy(app1, 4);

    const commentPayload = Buffer.from("COMMENT_DATA");
    const com = Buffer.alloc(4 + commentPayload.length);
    com[0] = 0xff;
    com[1] = 0xfe;
    com.writeUInt16BE(commentPayload.length + 2, 2);
    commentPayload.copy(com, 4);

    const withMeta = Buffer.concat([
      raw.subarray(0, 2),
      app1,
      com,
      raw.subarray(2),
      Buffer.from("TRAILING_GARBAGE"),
    ]);

    const stripped = stripJpegMetadata(withMeta);
    expect(stripped).not.toBeNull();
    expect(stripped!.includes(Buffer.from("SECRET_GPS"))).toBe(false);
    expect(stripped!.includes(Buffer.from("COMMENT_DATA"))).toBe(false);
    expect(stripped!.includes(Buffer.from("TRAILING_GARBAGE"))).toBe(false);
    expect(stripped![0]).toBe(0xff);
    expect(stripped![1]).toBe(0xd8);
    expect(stripped![stripped!.length - 2]).toBe(0xff);
    expect(stripped![stripped!.length - 1]).toBe(0xd9);
  });
});
