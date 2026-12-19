import { expect, it, vi } from "vitest";
import { setPictureInputSchema } from "../../packages/schemas/src";
import { createUuid } from "../../apps/web/src/common/retryKey";
import {
  isBrowserLimitedFormat,
  isSupportedPictureFile,
  MAX_PICTURE_FILE_BYTES,
  selectCompressedJpeg,
  validatePictureFile,
} from "../../apps/web/src/components/pictureUtils";

it("allows removal and rejects identity overrides, invalid keys and non-JPEG payloads", () => {
  const remove = { retryKey: crypto.randomUUID(), jpeg: null };
  expect(setPictureInputSchema.safeParse(remove).success).toBe(true);
  for (const patch of [
    { uid: "other" },
    { groupId: "a/b" },
    { retryKey: "" },
    { jpeg: "https://example.com" },
    { jpeg: "/9j/" + "a".repeat(65536) },
  ]) {
    expect(
      setPictureInputSchema.safeParse({ ...remove, ...patch }).success,
    ).toBe(false);
  }
});

it("accepts expanded image MIME types and extensions, including blank MIME with known extension", () => {
  for (const file of [
    { name: "photo.jpg", type: "image/jpeg", size: 1024 },
    { name: "photo.jfif", type: "", size: 1024 },
    { name: "photo.png", type: "image/png", size: 1024 },
    { name: "photo.webp", type: "image/webp", size: 1024 },
    { name: "anim.gif", type: "image/gif", size: 1024 },
    { name: "modern.avif", type: "", size: 1024 },
    { name: "old.bmp", type: "image/bmp", size: 1024 },
    { name: "icon.ico", type: "", size: 1024 },
    { name: "scan.tiff", type: "", size: 1024 },
    { name: "iphone.HEIC", type: "", size: 1024 },
    { name: "iphone.heif", type: "image/heif", size: 1024 },
  ]) {
    expect(isSupportedPictureFile(file)).toBe(true);
    expect(() => validatePictureFile(file)).not.toThrow();
  }

  expect(isBrowserLimitedFormat({ name: "iphone.HEIC", type: "" })).toBe(true);
  expect(isBrowserLimitedFormat({ name: "scan.tif", type: "" })).toBe(true);
  expect(isBrowserLimitedFormat({ name: "photo.webp", type: "image/webp" })).toBe(false);

  expect(() =>
    validatePictureFile({ name: "notes.pdf", type: "application/pdf", size: 1024 }),
  ).toThrow();
  expect(() =>
    validatePictureFile({ name: "huge.jpg", type: "image/jpeg", size: MAX_PICTURE_FILE_BYTES + 1 }),
  ).toThrow();
});

it("selects the highest quality JPEG under the size budget and falls back to the lowest", () => {
  const seen: number[] = [];
  const withinBudget = selectCompressedJpeg((q) => {
    seen.push(q);
    return q > 0.7 ? "a".repeat(50_000) : "a".repeat(20_000);
  });
  expect(withinBudget.length).toBe(20_000);
  expect(seen).toEqual([0.82, 0.72, 0.62]);

  const fallback = selectCompressedJpeg(() => "a".repeat(60_000), 40_000);
  expect(fallback.length).toBe(60_000);
});

it("generates a valid UUID retryKey even when crypto.randomUUID is unavailable", () => {
  const original = crypto.randomUUID;
  vi.stubGlobal("crypto", {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  });
  try {
    const id = createUuid();
    expect(setPictureInputSchema.safeParse({ retryKey: id, jpeg: null }).success).toBe(true);
  } finally {
    vi.unstubAllGlobals();
    expect(crypto.randomUUID).toBe(original);
  }
});
