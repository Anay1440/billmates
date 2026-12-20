import { expect, test } from "vitest";
import { parseHomeSnapshot } from "../../apps/web/src/offline/useStartupHome";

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

test("a complete Home cache may contain empty lists", () => {
  expect(parseHomeSnapshot("a", profile, [], [], [])?.account.uid).toBe("a");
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
