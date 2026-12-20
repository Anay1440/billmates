import { expect, test } from "vitest";
import { mergeImportParticipants } from "../../apps/web/src/components/GroupMigrationModalShared";

test("keep resolved names editable in file order and refresh outstanding matches", () => {
  const alex = { rawName: "Alex", reason: "Unknown", matchingPersonIds: [] };
  const sam = { ...alex, rawName: "Sam" };
  const updated = { ...alex, reason: "Ambiguous", matchingPersonIds: ["a", "b"] };
  const jo = { ...alex, rawName: "Jo" };
  expect(mergeImportParticipants([alex, sam], [updated, jo])).toEqual([updated, sam, jo]);
  expect(mergeImportParticipants([alex, sam], [])).toEqual([alex, sam]);
});
