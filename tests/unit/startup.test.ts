import { expect, test } from "vitest";
import { accountSyncState } from "../../apps/web/src/context/accountSnapshot";
import { parseHomeSnapshot, selectStartupHome } from "../../apps/web/src/offline/useStartupHome";

const profile = {
  uid: "a",
  email: null,
  displayName: "Test",
  username: "test",
  defaultCurrency: "INR",
  themeAccent: "Teal",
  appearanceMode: "dark",
  avatarUrl: null,
  onboardingCompleted: true,
  createdAt: "",
  updatedAt: "",
};

test("refresh continues across cached profile restoration until Firestore resolves", () => {
  const pending = { accountSynced: false, accountRefreshing: true };
  expect(accountSyncState(undefined)).toEqual(pending);
  expect(accountSyncState(undefined, "a")).toEqual(pending);
  expect(accountSyncState("a", "a")).toEqual({ accountSynced: true, accountRefreshing: false });
  expect(accountSyncState(null, "a")).toEqual({ accountSynced: false, accountRefreshing: false });
  expect(accountSyncState("b", "a").accountSynced).toBe(false);
});

test("a complete Home cache may contain empty lists", () => {
  expect(parseHomeSnapshot("a", profile, [], [], [])?.account.uid).toBe("a");
});

test("cached startup ends immediately on sign-out or a different verified user", () => {
  const saved = parseHomeSnapshot("a", profile, [], [], []);
  expect(selectStartupHome(saved, true, undefined)).toBe(saved);
  expect(selectStartupHome(saved, false, "a")).toBe(saved);
  expect(selectStartupHome(saved, false, "b")).toBeNull();
  expect(selectStartupHome(saved, false, undefined)).toBeNull();
});

test("startup skips a different or closing account and incomplete or malformed data", () => {
  expect(parseHomeSnapshot("b", profile, [], [], [])).toBeNull();
  expect(
    parseHomeSnapshot(
      "a",
      { ...profile, accountStatus: "closing" },
      [],
      [],
      [],
    ),
  ).toBeNull();
  expect(parseHomeSnapshot("a", profile, [], undefined, [])).toBeNull();
  expect(parseHomeSnapshot("a", profile, [], [], [{}])).toBeNull();
});
