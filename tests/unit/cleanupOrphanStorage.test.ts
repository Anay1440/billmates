import { describe, expect, it } from "vitest";
import {
  isOlderThanGraceWindow,
  ORPHAN_GRACE_WINDOW_MS,
  parseStorageObjectPath,
} from "../../functions/src/scheduled/cleanupOrphanStorage";

describe("parseStorageObjectPath", () => {
  it("parses user, personal, and group avatar paths", () => {
    expect(parseStorageObjectPath("avatars/users/u1/abc123.jpg")).toEqual({
      kind: "avatar_user",
      ownerId: "u1",
    });
    expect(parseStorageObjectPath("avatars/personal/u2/def456.jpg")).toEqual({
      kind: "avatar_personal",
      ownerId: "u2",
    });
    expect(parseStorageObjectPath("avatars/groups/grp_1/789abc.jpg")).toEqual({
      kind: "avatar_group",
      ownerId: "grp_1",
    });
  });

  it("parses receipt and staged receipt paths", () => {
    expect(parseStorageObjectPath("receipts/exp_42/att_abc-123")).toEqual({
      kind: "receipt",
      expenseId: "exp_42",
    });
    expect(
      parseStorageObjectPath("stagedReceipts/u1/rcpt_0123456789abcdef-uuid"),
    ).toEqual({
      kind: "staged_receipt",
      uid: "u1",
      receiptId: "rcpt_0123456789abcdef",
    });
  });

  it("returns unknown for unrecognized or nested paths", () => {
    expect(parseStorageObjectPath("other/file.jpg")).toEqual({ kind: "unknown" });
    expect(parseStorageObjectPath("avatars/users/u1/sub/file.jpg")).toEqual({
      kind: "unknown",
    });
  });
});

describe("isOlderThanGraceWindow", () => {
  const nowMs = Date.parse("2026-12-31T12:00:00.000Z");

  it("respects the 24-hour grace window", () => {
    expect(
      isOlderThanGraceWindow(
        new Date(nowMs - ORPHAN_GRACE_WINDOW_MS).toISOString(),
        nowMs,
      ),
    ).toBe(true);
    expect(
      isOlderThanGraceWindow(
        new Date(nowMs - ORPHAN_GRACE_WINDOW_MS + 1000).toISOString(),
        nowMs,
      ),
    ).toBe(false);
  });

  it("returns false for missing or invalid timestamps", () => {
    expect(isOlderThanGraceWindow(undefined, nowMs)).toBe(false);
    expect(isOlderThanGraceWindow("not-a-date", nowMs)).toBe(false);
  });
});
