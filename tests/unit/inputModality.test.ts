import { describe, expect, it, vi } from "vitest";
import { hasFinePointer } from "../../apps/web/src/common/inputModality";

describe("hasFinePointer", () => {
  it("reports true when the primary pointer is a mouse or trackpad", () => {
    expect(hasFinePointer(() => ({ matches: true }))).toBe(true);
  });

  it("reports false when the primary pointer is touch", () => {
    expect(hasFinePointer(() => ({ matches: false }))).toBe(false);
  });

  it("falls back to autofocus when matchMedia is unavailable", () => {
    vi.stubGlobal("window", undefined);
    try {
      expect(hasFinePointer()).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
