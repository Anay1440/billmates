import { expect, it } from "vitest";
import { safeFields } from "../../functions/src/common/logger";

it("allows timing and retry metrics while excluding raw payloads and identifiers", () => {
  expect(safeFields({ attempts: 2, durationMs: 8, tool: "add_expense", status: "sensitive", amountMinor: 22,
    uid: "user", fileName: "private", url: {}, error: { message: "private" }, errorText: "private" }))
    .toEqual({ attempts: 2, durationMs: 8, tool: "add_expense" });
});
