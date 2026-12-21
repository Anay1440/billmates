import { expect, it } from "vitest";
import type { UserAccount } from "../../packages/schemas/src";
import {
  resolveAccountSnapshot,
  shouldIgnoreMissingAccount,
} from "../../apps/web/src/context/accountSnapshot";

const cached = { uid: "fixture" } as UserAccount;

it("waits for Firestore on a cache miss before routing to onboarding", () => {
  expect(resolveAccountSnapshot(undefined, null, false)).toBeUndefined();
  expect(resolveAccountSnapshot(null, cached, false)).toBeNull();
  expect(resolveAccountSnapshot(cached, null, false)).toBe(cached);
});

it("uses a cached profile offline even when the listener fails first", () => {
  expect(resolveAccountSnapshot(undefined, cached, false)).toBe(cached);
  expect(resolveAccountSnapshot(undefined, undefined, true)).toBeUndefined();
  expect(resolveAccountSnapshot(undefined, cached, true)).toBe(cached);
});

it("ignores a stale missing snapshot while awaiting onboarding confirmation", () => {
  expect(shouldIgnoreMissingAccount("fixture", "fixture")).toBe(true);
  expect(shouldIgnoreMissingAccount("fixture", "other")).toBe(false);
  expect(shouldIgnoreMissingAccount(null, "fixture")).toBe(false);
});
