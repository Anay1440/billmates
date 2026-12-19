import { MAX_ATTACHMENT_BYTES } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
export async function fetchReceipt(fileUrl: string) {
  const response = await fetch(fileUrl, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    throw new HttpsError(
      "failed-precondition",
      "Could not fetch attachment from the trusted assistant file reference.",
    );
  }
  const reader = response.body?.getReader();
  if (!reader) throw new HttpsError("invalid-argument", "Empty receipt.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ATTACHMENT_BYTES) {
      await reader.cancel();
      throw new HttpsError("invalid-argument", "Receipt exceeds 10 MB.");
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  return bytes;
}
