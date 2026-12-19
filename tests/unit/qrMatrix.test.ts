import { describe, expect, it } from "vitest";
import { buildQrMatrixLayout } from "../../apps/web/src/common/qrMatrix";

describe("buildQrMatrixLayout", () => {
  const sampleUrl = "https://billmates.example/invite/friend_abc123def456";

  it("places three finder eyes and surrounds the matrix with a quiet zone", () => {
    const layout = buildQrMatrixLayout(sampleUrl);

    expect(layout.quietZone).toBe(2);
    expect(layout.totalSize).toBe(layout.moduleCount + 4);
    expect(layout.eyes).toEqual([
      { x: 2, y: 2 },
      { x: layout.moduleCount - 7 + 2, y: 2 },
      { x: 2, y: layout.moduleCount - 7 + 2 },
    ]);
  });

  it("includes center modules when rendering without a cutout", () => {
    const layout = buildQrMatrixLayout(sampleUrl);
    const centerMin = Math.floor(layout.totalSize / 2) - 3;
    const centerMax = Math.floor(layout.totalSize / 2) + 3;
    const centerDots = layout.dots.filter(
      (dot) =>
        dot.x >= centerMin &&
        dot.x <= centerMax &&
        dot.y >= centerMin &&
        dot.y <= centerMax,
    );
    expect(centerDots.length).toBeGreaterThan(0);
  });

  it("excludes finder pattern regions from data dots", () => {
    const layout = buildQrMatrixLayout(sampleUrl);
    const dotsInEyes = layout.dots.filter((dot) =>
      layout.eyes.some(
        (eye) =>
          dot.x >= eye.x &&
          dot.x < eye.x + 7 &&
          dot.y >= eye.y &&
          dot.y < eye.y + 7,
      ),
    );
    expect(dotsInEyes).toHaveLength(0);
  });

  it("supports a custom quiet zone", () => {
    const layout = buildQrMatrixLayout(sampleUrl, 4);
    expect(layout.quietZone).toBe(4);
    expect(layout.totalSize).toBe(layout.moduleCount + 8);
    expect(layout.eyes[0]).toEqual({ x: 4, y: 4 });
  });
});
