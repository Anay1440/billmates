import { PICTURE_SIZE } from "@billmates/schemas";

export const MAX_PICTURE_FILE_BYTES = 15 * 1024 ** 2;
export const MAX_PICTURE_BASE64_LENGTH = 48_000;

export const ACCEPTED_PICTURE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/tiff",
  "image/heic",
  "image/heif",
] as const;

export const ACCEPTED_PICTURE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".jfif",
  ".pjpeg",
  ".pjp",
  ".png",
  ".webp",
  ".gif",
  ".avif",
  ".bmp",
  ".ico",
  ".tif",
  ".tiff",
  ".heic",
  ".heif",
] as const;

export const PICTURE_ACCEPT = [
  ...ACCEPTED_PICTURE_TYPES,
  ...ACCEPTED_PICTURE_EXTENSIONS,
].join(",");

const JPEG_QUALITY_STEPS = [0.82, 0.72, 0.62, 0.52, 0.42] as const;

const ACCEPTED_TYPE_SET = new Set<string>(ACCEPTED_PICTURE_TYPES);
const BROWSER_LIMITED_EXTENSIONS = new Set([".heic", ".heif", ".tif", ".tiff"]);
const BROWSER_LIMITED_TYPES = new Set(["image/heic", "image/heif", "image/tiff"]);

function getFileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

export function isSupportedPictureFile(file: Pick<File, "name" | "type">): boolean {
  const mime = file.type.toLowerCase();
  if (mime && ACCEPTED_TYPE_SET.has(mime)) return true;
  const ext = getFileExtension(file.name);
  return ACCEPTED_PICTURE_EXTENSIONS.includes(
    ext as (typeof ACCEPTED_PICTURE_EXTENSIONS)[number],
  );
}

export function isBrowserLimitedFormat(file: Pick<File, "name" | "type">): boolean {
  const mime = file.type.toLowerCase();
  if (mime && BROWSER_LIMITED_TYPES.has(mime)) return true;
  return BROWSER_LIMITED_EXTENSIONS.has(getFileExtension(file.name));
}

export function validatePictureFile(
  file: Pick<File, "name" | "type" | "size">,
): void {
  if (!isSupportedPictureFile(file) || file.size > MAX_PICTURE_FILE_BYTES) {
    throw new Error(
      "Choose a supported image (JPEG, PNG, WebP, GIF, AVIF, BMP, ICO, TIFF, HEIC/HEIF) up to 15 MB.",
    );
  }
}

export function selectCompressedJpeg(
  encode: (quality: number) => string,
  maxLength = MAX_PICTURE_BASE64_LENGTH,
): string {
  let last = "";
  for (const quality of JPEG_QUALITY_STEPS) {
    last = encode(quality);
    if (last.length <= maxLength) return last;
  }
  return last;
}

function drawCroppedSquare(image: ImageBitmap): HTMLCanvasElement {
  const side = Math.min(image.width, image.height);
  let sx = (image.width - side) / 2;
  let sy = (image.height - side) / 2;
  let currentSize = side;
  let source: CanvasImageSource = image;

  // Step-down halving reduces aliasing when scaling large photos to 128px.
  while (currentSize / 2 >= PICTURE_SIZE * 1.5) {
    const nextSize = Math.round(currentSize / 2);
    const step = document.createElement("canvas");
    step.width = step.height = nextSize;
    const stepCtx = step.getContext("2d");
    if (!stepCtx) break;
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = "high";
    stepCtx.drawImage(source, sx, sy, currentSize, currentSize, 0, 0, nextSize, nextSize);
    source = step;
    sx = 0;
    sy = 0;
    currentSize = nextSize;
  }

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PICTURE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to prepare picture.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PICTURE_SIZE, PICTURE_SIZE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, currentSize, currentSize, 0, 0, PICTURE_SIZE, PICTURE_SIZE);
  return canvas;
}

export async function cropAndCompressPicture(file: File): Promise<string> {
  validatePictureFile(file);
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    if (isBrowserLimitedFormat(file)) {
      throw new Error(
        "This browser cannot open HEIC/HEIF or TIFF files. Try JPEG, PNG, WebP, or AVIF.",
      );
    }
    throw new Error("Unable to open this picture. Try another file.");
  }
  try {
    const canvas = drawCroppedSquare(image);
    return selectCompressedJpeg((quality) =>
      canvas.toDataURL("image/jpeg", quality).split(",")[1]!,
    );
  } finally {
    image.close();
  }
}
