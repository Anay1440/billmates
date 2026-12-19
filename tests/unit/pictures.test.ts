import { expect, it } from "vitest";
import { setPictureInputSchema } from "../../packages/schemas/src";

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
