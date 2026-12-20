import { deleteApp, initializeApp } from "firebase/app";
import { and, collection, getFirestore, or, query, queryEqual, where } from "firebase/firestore";
import { afterAll, expect, it } from "vitest";
import { friendPairQueries } from "../../apps/web/src/pages/friendPairQueries";

const app = initializeApp({ projectId: "demo-billmates" }, "friend-query-test");
const pairs = collection(getFirestore(app), "pairBalances");
afterAll(() => deleteApp(app));

it("combines both pair directions with the access filter and deduplicates identities", () => {
  const queries = friendPairQueries(pairs, "me", ["alias", "me", "alias"]);
  expect(queries).toHaveLength(1);
  const expected = query(pairs, and(
    where("authorizedUids", "array-contains", "me"),
    or(where("personLow", "in", ["me", "alias"]), where("personHigh", "in", ["me", "alias"])),
  ));
  expect(queryEqual(queries[0]!, expected)).toBe(true);
});

it("uses one query per 15 distinct identities including the current account", () => {
  const aliases = Array.from({ length: 30 }, (_, i) => "alias-" + i);
  expect(friendPairQueries(pairs, "me", [])).toHaveLength(1);
  expect(friendPairQueries(pairs, "me", aliases.slice(0, 14))).toHaveLength(1);
  expect(friendPairQueries(pairs, "me", aliases.slice(0, 15))).toHaveLength(2);
  expect(friendPairQueries(pairs, "me", aliases)).toHaveLength(3);
});
