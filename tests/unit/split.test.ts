import { describe, it, expect } from "vitest";
import { splitEqually } from "../../packages/core/src";
describe("equal shares in minor units", () => {
  it("allocates a stable remainder", () =>
    expect(splitEqually(100, 3)).toEqual([34, 33, 33]));
  it("splits the Goa lunch", () =>
    expect(splitEqually(90000, 3)).toEqual([30000, 30000, 30000]));
  it.each([
    [-1, 3],
    [0, 0],
    [1.1, 3],
    [Number.MAX_SAFE_INTEGER + 1, 2],
  ])("rejects %d / %d", (amount, count) => {
    expect(() => splitEqually(amount, count)).toThrow(RangeError);
  });
});
