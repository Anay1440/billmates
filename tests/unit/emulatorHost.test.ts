import { describe, expect, it } from "vitest";
import { emulatorHost } from "../../apps/web/src/common/emulatorHost";

describe("emulator host selection", () => {
  it.each(["localhost", "127.0.0.1", "::1", "[::1]", ""])(
    "keeps loopback access for %s",
    (hostname) => {
      expect(emulatorHost(hostname)).toBe("127.0.0.1");
    },
  );

  it.each(["192.168.1.20", "10.0.0.5", "my-pc.local"])(
    "uses the page host so phones reach the same computer (%s)",
    (hostname) => {
      expect(emulatorHost(hostname)).toBe(hostname);
    },
  );
});
