import { createHash } from "node:crypto";
import {
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  type AttachmentContentType,
} from "@billmates/schemas";
import { describeUrlForLog, logger } from "./logger";

const TRUSTED_REMOTE_FILE_HOSTS = new Set<string>([
  "files.oaiusercontent.com",
  "chatgpt.com",
  "cdn.openai.com",
  "storage.googleapis.com",
  "content-storage.googleapis.com",
]);

// Match only object storage endpoints. A provider hostname does not establish who owns the file.
const STORAGE_HOST_PATTERNS = [
  /^[a-z0-9]{3,24}(?:-secondary)?\.blob\.core\.windows\.net$/,
  /^[a-z0-9-]+\.storage\.googleapis\.com$/,
  // S3 path-style and bucket hosts, including regional and dual-stack endpoints.
  /^(?:[a-z0-9-]+\.)?s3(?:(?:\.dualstack)?[.-][a-z]{2}(?:-[a-z]+){1,3}-\d+)?\.amazonaws\.com$/,
  /^[a-z0-9-]+\.s3-accelerate(?:\.dualstack)?\.amazonaws\.com$/,
];

const ALLOWED_TYPE_SET = new Set<string>(ALLOWED_ATTACHMENT_CONTENT_TYPES);
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
const MAX_BASE64_CHARS = Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 128;

export function decodeBase64Attachment(
  raw: string,
  declaredContentType?: AttachmentContentType,
): { ok: true; bytes: Buffer; contentType: AttachmentContentType } | { ok: false; message: string; tooLarge?: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, message: "Receipt data cannot be empty." };
  }

  let dataUriType: AttachmentContentType | undefined;
  let payload = trimmed;

  if (trimmed.startsWith("data:")) {
    const commaIdx = trimmed.indexOf(",");
    if (commaIdx === -1) {
      return { ok: false, message: "Malformed data URL for receipt." };
    }
    const header = trimmed.slice(5, commaIdx);
    if (!/;base64$/i.test(header)) {
      return {
        ok: false,
        message: "Data URL must be base64-encoded (data:<type>;base64,...).",
      };
    }
    const mime = header.slice(0, -";base64".length).trim().toLowerCase();
    if (!ALLOWED_TYPE_SET.has(mime)) {
      return {
        ok: false,
        message: `Unsupported receipt content type: ${mime || "unknown"}. Use JPEG, PNG, WebP, GIF, or PDF.`,
      };
    }
    dataUriType = mime as AttachmentContentType;
    payload = trimmed.slice(commaIdx + 1);
  }

  const compact = payload.replace(/\s+/g, "");
  if (!compact) {
    return { ok: false, message: "Receipt base64 payload is empty." };
  }
  if (compact.length > MAX_BASE64_CHARS) {
    return {
      ok: false,
      tooLarge: true, message: "Receipt exceeds the 10 MB maximum file size.",
    };
  }
  if (compact.length % 4 !== 0 || !BASE64_PATTERN.test(compact)) {
    return { ok: false, message: "Invalid base64 encoding for receipt." };
  }

  if (dataUriType && declaredContentType && dataUriType !== declaredContentType) {
    return {
      ok: false,
      message: `Content type mismatch: data URL is ${dataUriType} but contentType is ${declaredContentType}.`,
    };
  }

  const resolvedType = declaredContentType ?? dataUriType;
  if (!resolvedType) {
    return {
      ok: false,
      message:
        "Specify contentType (image/jpeg, image/png, image/webp, image/gif, or application/pdf) or provide a base64 data URL.",
    };
  }

  const bytes = Buffer.from(compact, "base64");
  if (bytes.length > MAX_ATTACHMENT_BYTES) return { ok: false, tooLarge: true, message: "Receipt exceeds 10 MB." };
  if (!verifyFileMagicBytes(bytes, resolvedType)) {
    return {
      ok: false,
      message:
        "Receipt file failed format or size validation (max 10 MB image or PDF).",
    };
  }

  return { ok: true, bytes, contentType: resolvedType };
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sanitizeFileName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._ -]/g, "_").trim();
  return (cleaned || "receipt").slice(0, 180);
}

export function verifyFileMagicBytes(
  buffer: Buffer,
  contentType: AttachmentContentType,
): boolean {
  if (buffer.length === 0 || buffer.length > MAX_ATTACHMENT_BYTES) {
    return false;
  }
  switch (contentType) {
    case "application/pdf":
      return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
    case "image/png":
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case "image/jpeg":
      return (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );
    case "image/gif": {
      const header = buffer.subarray(0, 6).toString("ascii");
      return header === "GIF87a" || header === "GIF89a";
    }
    case "image/webp":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    default:
      return false;
  }
}

export function isTrustedRemoteFileUrl(rawUrl: string): boolean {
  const urlInfo = describeUrlForLog(rawUrl);
  try {
    const parsed = new URL(rawUrl);
    const hostname = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:" || parsed.port || parsed.username || parsed.password) {
      logger.warn("Untrusted remote file URL rejected (scheme/port/auth check)", {
        url: urlInfo,
      });
      return false;
    }
    const trusted = TRUSTED_REMOTE_FILE_HOSTS.has(hostname) ||
      STORAGE_HOST_PATTERNS.some((pattern) => pattern.test(hostname));
    if (!trusted) {
      logger.warn("Untrusted remote file URL rejected (host not in allowlist)", {
        url: urlInfo,
        hostname,
        trustedExactHosts: Array.from(TRUSTED_REMOTE_FILE_HOSTS),
      });
    } else {
      logger.info("Trusted remote file URL accepted", {
        url: urlInfo,
        hostname,
      });
    }
    return trusted;
  } catch {
    logger.warn("Untrusted remote file URL rejected (invalid URL)", {
      url: urlInfo,
    });
    return false;
  }
}
