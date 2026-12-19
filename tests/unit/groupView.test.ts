import { describe, expect, it } from "vitest";
import { resolveGroupView } from "../../apps/web/src/utils/groupView";

describe("group navigation", () => {
  const groups = [{ groupId: "first" }, { groupId: "second" }];
  it("keeps the directory and unavailable links free of unrelated ledgers", () => {
    for (const id of [undefined, "unknown"]) {
      expect(resolveGroupView(groups, id, null)).toEqual({
        createOpen: false,
        selectedGroup: null,
      });
    }
  });
  it("opens creation only from the directory, including Home shortcuts", () => {
    expect(resolveGroupView(groups, undefined, "1")).toEqual({
      createOpen: true,
      selectedGroup: null,
    });
    expect(resolveGroupView(groups, "second", "1")).toEqual({
      createOpen: false,
      selectedGroup: groups[1],
    });
  });
});
