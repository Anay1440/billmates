import { MAX_ATTACHMENT_BYTES, type AttachmentContentType } from "@billmates/schemas";

export const MAX_RECEIPT_LONG_EDGE = 1800;
export const MAX_RAW_RECEIPT_IMAGE_BYTES = 25 * 1024 * 1024;
export const RECEIPT_IMAGE_QUALITY = 0.8;

const COMPRESSIBLE_RECEIPT_TYPES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export interface CompressedReceiptResult {
  readonly blob: Blob;
  readonly fileName: string;
  readonly contentType: AttachmentContentType;
}

export function isCompressibleReceiptType(type: string): boolean {
  return COMPRESSIBLE_RECEIPT_TYPES.has(type.toLowerCase());
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxLongEdge = MAX_RECEIPT_LONG_EDGE,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const longEdge = Math.max(width, height);
  if (longEdge <= maxLongEdge) return { width, height };
  const scale = maxLongEdge / longEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function replaceFileExtension(fileName: string, contentType: AttachmentContentType): string {
  const ext =
    contentType === "image/webp"
      ? ".webp"
      : contentType === "image/jpeg"
        ? ".jpg"
        : contentType === "image/png"
          ? ".png"
          : contentType === "image/gif"
            ? ".gif"
            : ".pdf";
  const dot = fileName.lastIndexOf(".");
  if (dot > 0) return `${fileName.slice(0, dot)}${ext}`;
  return `${fileName}${ext}`;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: "image/webp" | "image/jpeg",
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

function drawResized(image: ImageBitmap, width: number, height: number): HTMLCanvasElement {
  let currentWidth = image.width;
  let currentHeight = image.height;
  let source: CanvasImageSource = image;

  // Step-down halving reduces moiré/aliasing on fine receipt text.
  while (currentWidth / 2 >= width * 1.5 && currentHeight / 2 >= height * 1.5) {
    const nextWidth = Math.max(width, Math.round(currentWidth / 2));
    const nextHeight = Math.max(height, Math.round(currentHeight / 2));
    const step = document.createElement("canvas");
    step.width = nextWidth;
    step.height = nextHeight;
    const stepCtx = step.getContext("2d");
    if (!stepCtx) break;
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = "high";
    stepCtx.drawImage(source, 0, 0, currentWidth, currentHeight, 0, 0, nextWidth, nextHeight);
    source = step;
    currentWidth = nextWidth;
    currentHeight = nextHeight;
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to prepare receipt image.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, currentWidth, currentHeight, 0, 0, width, height);
  return canvas;
}

export async function compressReceiptFile(file: File): Promise<CompressedReceiptResult> {
  const originalType = file.type.toLowerCase() as AttachmentContentType;
  if (!isCompressibleReceiptType(originalType)) {
    return { blob: file, fileName: file.name, contentType: originalType };
  }
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    return { blob: file, fileName: file.name, contentType: originalType };
  }

  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { blob: file, fileName: file.name, contentType: originalType };
  }

  try {
    const { width, height } = computeScaledDimensions(image.width, image.height);
    const canvas = drawResized(image, width, height);

    let candidate = await canvasToBlob(canvas, "image/webp", RECEIPT_IMAGE_QUALITY);
    // Older browsers silently fall back to image/png when WebP encoding is unsupported.
    if (!candidate || candidate.type !== "image/webp") {
      candidate = await canvasToBlob(canvas, "image/jpeg", RECEIPT_IMAGE_QUALITY);
    }

    if (
      candidate &&
      (candidate.type === "image/webp" || candidate.type === "image/jpeg") &&
      (candidate.size < file.size || file.size > MAX_ATTACHMENT_BYTES)
    ) {
      const nextType = candidate.type as AttachmentContentType;
      return {
        blob: candidate,
        fileName: replaceFileExtension(file.name, nextType),
        contentType: nextType,
      };
    }

    return { blob: file, fileName: file.name, contentType: originalType };
  } finally {
    image.close();
  }
}
