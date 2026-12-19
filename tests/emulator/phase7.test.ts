import { it } from "vitest";
import { smokeTest } from "../../scripts/smoke";

it("passes public deployment probes through Hosting", async () => {
  await smokeTest("http://127.0.0.1:5000");
}, 60000);
