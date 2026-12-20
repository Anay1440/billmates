import { describe, expect, it } from "vitest";
import { importJobSummarySchema } from "../../packages/schemas/src";
import {
  activityKey,
  compareActivity,
} from "../../apps/web/src/pages/activityPages";

function job(importId: string, createdAt = "2026-05-01T00:00:00Z") {
  return importJobSummarySchema.parse({
    importId,
    createdAt,
    updatedAt: createdAt,
    ownerUid: "me",
    groupId: "trip",
    format: "splitwise_csv",
    status: "completed",
    nextIndex: 1,
    importedCount: 1,
    replayedCount: 0,
    heldCount: 0,
    invalidCount: 0,
    skippedCount: 0,
  });
}

describe("Activity ordering keys", () => {
  it("orders by descending createdAt with descending document ID tie-breaking", () => {
    const items = [
      activityKey(job("a", "2026-05-01T00:00:00Z")),
      activityKey(job("c", "2026-04-20T00:00:00Z")),
      activityKey(job("b", "2026-05-01T00:00:00Z")),
    ];
    expect(items.sort(compareActivity).map((item) => item.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
  });
});
