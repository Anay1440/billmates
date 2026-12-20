import { expect, it } from "vitest";
import { notificationDestination } from "../../apps/web/src/common/notificationDestination";

it("keeps the same outlet when consuming notification targets and preserves other page controls", () => {
  const path = "/app/groups/trip";
  const page = notificationDestination(path, "?tab=one%20two");
  expect(page.hasLink).toBe(false);
  for (const kind of ["expense", "settlement", "schedule"]) {
    const link = notificationDestination(path, `?${kind}=id%2B1&tab=one%20two`);
    expect(link).toEqual({ kind, id: "id+1", view: page.view, hasLink: true });
  }
  expect(notificationDestination("/app/settings", "?section=device").view).toBe(
    "/app/settings?section=device",
  );
});

it("discards malformed notification targets before looking up a document", () => {
  for (const id of ["", ".", "..", "other%2Fcomments%2Fid"]) {
    const link = notificationDestination("/app/activity", "?expense=" + id);
    expect(link.hasLink).toBe(true);
    expect(link.view).toBe("/app/activity");
    expect(link.id).toBeNull();
  }
});
