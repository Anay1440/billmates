import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import type { ExpressRequest } from "../../functions/src/common/oauthHelpers";
import { verifyMcpBearerToken } from "../../functions/src/mcp/oauthVerify";

vi.mock("../../functions/src/admin", () => {
  throw new Error("OAuth discovery must not load Firebase Admin");
});

it("shares one Hosting target for assistant requests and leaves approval pages in the PWA", () => {
  const config = JSON.parse(readFileSync("firebase.json", "utf8"));
  const routes = new Map(
    config.hosting.rewrites.map(
      (rule: { source: string; function?: { functionId: string } }) =>
        [rule.source, rule.function?.functionId],
    ),
  );
  for (const path of [
    "/mcp", "/mcp/**", "/.well-known/**", "/oauth/register",
    "/oauth/authorize", "/oauth/token", "/oauth/revoke",
  ]) {
    expect(routes.get(path), path).toBe("mcp");
  }
  for (const path of ["/oauth/**", "/oauth/consent", "/oauth/approve"]) {
    expect(routes.has(path), path).toBe(false);
  }
  expect(routes.get("/api/attachments/**")).toBe("attachments");
});

it("responds to an unauthenticated MCP probe without loading the database", async () => {
  const origin = "https://example.test";
  const req = { headers: {} } as ExpressRequest;
  expect(await verifyMcpBearerToken(req, origin)).toMatchObject({
    ok: false,
    status: 401,
    wwwAuthenticate: expect.stringContaining(
      origin + "/.well-known/oauth-protected-resource",
    ),
  });
});
