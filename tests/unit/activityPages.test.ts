import { describe, expect, it } from "vitest";
import { importJobSummarySchema } from "../../packages/schemas/src";
import {
  activityBoundary,
  activityKey,
  cachedActivity,
  compareActivity,
  mergeActivityHead,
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

describe("Activity paging", () => {
  it("advances the newest unfinished stream, independently for each filter", () => {
    const sources = [
      { name: "expenses", cursor: activityKey(job("a")) },
      { name: "settlements", cursor: activityKey(job("b")) },
      {
        name: "importActivity",
        cursor: activityKey(job("c", "2026-04-01T00:00:00Z")),
      },
    ];
    expect(activityBoundary(sources, "all")?.name).toBe("settlements");
    expect(activityBoundary(sources, "personal")?.name).toBe("expenses");
    expect(activityBoundary(sources, "expenses")?.name).toBe("expenses");
    expect(activityBoundary(sources.slice(2), "settlements")).toBeUndefined();
    expect(activityBoundary([{ name: "expenses" }], "all")).toBeUndefined();
    const cutoff = activityBoundary(sources, "all")!.cursor;
    expect(
      sources.filter((s) => compareActivity(s.cursor, cutoff) <= 0),
    ).toEqual([sources[1]]);
  });

  it("retains rows pushed out of the live window, replaces edits and drops removed rows", () => {
    const previous = {
      rows: ["d", "c", "b", "a"].map((id) => job(id)),
      more: false,
    };
    const edited = { ...job("d"), importedCount: 2 };
    const inserted = mergeActivityHead(previous, [job("e"), edited], 2);
    expect(inserted.rows).toEqual([
      job("e"),
      edited,
      job("c"),
      job("b"),
      job("a"),
    ]);
    expect(inserted.more).toBe(false);
    expect(mergeActivityHead(inserted, [job("e"), job("c")], 2).rows).toEqual(
      ["e", "c", "b", "a"].map((id) => job(id)),
    );
    expect(mergeActivityHead(previous, [job("a")], 2)).toEqual({
      rows: [job("a")],
      more: false,
    });
  });

  it("resets a disjoint live window and allows paging beyond a truncated cache", () => {
    const previous = { rows: [job("b"), job("a")], more: false };
    const rows = [job("z"), job("y")];
    expect(mergeActivityHead(previous, rows, 2)).toEqual({ rows, more: true });
    expect(cachedActivity({ rows: [1, 2, 3, 4], more: false }, 1)).toEqual({
      rows: [1, 2, 3],
      more: true,
    });
  });
});
