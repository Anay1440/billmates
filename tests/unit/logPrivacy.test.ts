import { expect, it } from "vitest";
import { safeFields } from "../../functions/src/common/logger";

it("allows timing and retry metrics while excluding raw payloads and identifiers", () => {
  expect(safeFields({ attempts: 2, durationMs: 8, tool: "add_expense", status: "sensitive", amountMinor: 22,
    uid: "user", fileName: "private", url: {}, error: { message: "private" }, errorText: "private" }))
    .toEqual({ attempts: 2, durationMs: 8, tool: "add_expense" });
});

it("keeps MCP auth durations and drops credentials and malformed measurements", () => {
  const metrics = {
    restAuth: true, credentialsMs: 10, tokenReadMs: 12, grantUserReadMs: 7,
    lastUsedWriteMs: 4, scopeValidationMs: 0,
  };
  expect(safeFields({ ...metrics, token: "private", grantId: "private", uid: "private" }))
    .toEqual(metrics);
  expect(safeFields({ tokenReadMs: "private", restAuth: { uid: "private" } })).toEqual({});
});
