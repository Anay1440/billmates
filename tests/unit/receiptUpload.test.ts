import { fetchReceipt } from "../../functions/src/api/fetchReceipt";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeBase64Attachment } from "../../functions/src/common/attachmentValidation";
import {
  mcpAttachmentInputSchema,
  stagedReceiptSchema,
} from "../../packages/schemas/src";

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);

const VALID_PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
  "utf8",
);

describe("MCP receipt base64 upload validation & schemas", () => {
  it("decodes raw base64 receipts with explicit contentType and magic byte verification", () => {
    const res = decodeBase64Attachment(
      VALID_PNG_BYTES.toString("base64"),
      "image/png",
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.contentType).toBe("image/png");
    expect(res.bytes.equals(VALID_PNG_BYTES)).toBe(true);
  });

  it("decodes base64 data URLs and infers contentType", () => {
    const dataUrl = `data:application/pdf;base64,${VALID_PDF_BYTES.toString("base64")}`;
    const res = decodeBase64Attachment(dataUrl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.contentType).toBe("application/pdf");
    expect(res.bytes.equals(VALID_PDF_BYTES)).toBe(true);
  });

  it("rejects MIME mismatches, invalid magic bytes, malformed base64 and unsupported types", () => {
    const pngDataUrl = `data:image/png;base64,${VALID_PNG_BYTES.toString("base64")}`;
    expect(decodeBase64Attachment(pngDataUrl, "application/pdf").ok).toBe(
      false,
    );
    expect(
      decodeBase64Attachment(
        Buffer.from("not a png").toString("base64"),
        "image/png",
      ).ok,
    ).toBe(false);
    expect(decodeBase64Attachment("!!!not-base64!!!", "image/png").ok).toBe(
      false,
    );
    expect(
      decodeBase64Attachment("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=").ok,
    ).toBe(false);
    expect(decodeBase64Attachment(VALID_PNG_BYTES.toString("base64")).ok).toBe(
      false,
    );
  });

  it("validates staged receipt and MCP attachment input schemas", () => {
    expect(
      mcpAttachmentInputSchema.safeParse({ receiptId: "rcpt_abc123" }).success,
    ).toBe(true);
    expect(
      mcpAttachmentInputSchema.safeParse({
        fileName: "lunch.png",
        dataBase64: VALID_PNG_BYTES.toString("base64"),
        contentType: "image/png",
      }).success,
    ).toBe(true);

    expect(
      stagedReceiptSchema.safeParse({
        receiptId: "rcpt_abc123",
        uploadedBy: "u1",
        grantId: "g1",
        storagePath: "stagedReceipts/u1/rcpt_abc123",
        fileName: "lunch.png",
        contentType: "image/png",
        sizeBytes: VALID_PNG_BYTES.length,
        status: "ready",
        attachedExpenseId: null,
        attachedAttachmentId: null,
        uploadId: "up-1",
        expiresAtMs: Date.now() + 60_000,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }).success,
    ).toBe(true);
  });
});

describe("native chat file downloads", () => {
  const url = "https://files.oaiusercontent.com/synthetic";
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("infers missing metadata from the original file and prohibits redirects", async () => {
    const fetchMock = vi.fn(async () => new Response(VALID_PNG_BYTES));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchReceipt(url)).toEqual({
      contentType: "image/png",
      bytes: VALID_PNG_BYTES,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ redirect: "error" }),
    );
    await expect(fetchReceipt(url, "application/pdf")).rejects.toMatchObject({
      reason: "INVALID_FILE_FORMAT",
    });
  });

  it.each([
    "oaisdmntprcentralindia.blob.core.windows.net",
    "receiptstore-secondary.blob.core.windows.net",
    "s3.amazonaws.com",
    "receipts.s3.amazonaws.com",
    "s3.ap-south-1.amazonaws.com",
    "receipts.s3.us-east-2.amazonaws.com",
    "receipts.s3-us-west-2.amazonaws.com",
    "receipts.s3.dualstack.eu-west-1.amazonaws.com",
    "receipts.s3-accelerate.dualstack.amazonaws.com",
    "storage.googleapis.com",
    "receipts.storage.googleapis.com",
    "content-storage.googleapis.com",
  ])(
    "downloads a signed receipt from %s without rewriting its URL",
    async (host) => {
      const signed =
        "https://" + host + "/synthetic/receipt%20file.pdf?sig=test%2Bvalue";
      const fetchMock = vi.fn(async () => new Response(VALID_PDF_BYTES));
      vi.stubGlobal("fetch", fetchMock);
      expect(await fetchReceipt(signed)).toEqual({
        contentType: "application/pdf",
        bytes: VALID_PDF_BYTES,
      });
      expect(fetchMock).toHaveBeenCalledWith(
        signed,
        expect.objectContaining({ redirect: "error" }),
      );
    },
  );

  it("rejects untrusted inputs before requesting any bytes", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const file of [
      "https://127.0.0.1/",
      "https://chatgpt.com:1234/a",
      "https://user@chatgpt.com/a",
      "https://files.oaiusercontent.com.example.org/",
      "https://account.blob.core.windows.net.example.org/",
      "https://accountblob.core.windows.net/",
      "https://account.file.core.windows.net/",
      "http://account.blob.core.windows.net/",
      "https://account.blob.core.windows.net@127.0.0.1/",
      "https://receipts.s3.us-east-1.amazonaws.com.example.org/",
      "https://receipts.s3-website-us-east-1.amazonaws.com/",
      "https://ec2.us-east-1.amazonaws.com/",
      "https://storage.googleapis.com.example.org/",
      "https://notstorage.googleapis.com/",
      "https://compute.googleapis.com/",
      "https://receipts.storage.googleapis.com:8443/",
    ]) {
      await expect(fetchReceipt(file)).rejects.toMatchObject({
        reason: "FILE_URL_NOT_TRUSTED",
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("distinguishes expired references, transport errors, oversized files and invalid content", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 410 }))
        .mockRejectedValueOnce(new Error("sensitive signed URL"))
        .mockResolvedValueOnce(
          new Response(new Uint8Array(10 * 1024 * 1024 + 1)),
        )
        .mockResolvedValueOnce(new Response("not a receipt")),
    );
    for (const reason of [
      "FILE_URL_EXPIRED",
      "FILE_DOWNLOAD_FAILED",
      "FILE_TOO_LARGE",
      "INVALID_FILE_FORMAT",
    ]) {
      await expect(fetchReceipt(url)).rejects.toMatchObject({
        reason,
        message: expect.not.stringContaining("sensitive"),
      });
    }
  });
});
