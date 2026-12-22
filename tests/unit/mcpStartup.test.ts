import { expect, it, vi } from "vitest";
import type { ExpressRequest } from "../../functions/src/common/oauthHelpers";
import { verifyMcpBearerToken } from "../../functions/src/mcp/oauthVerify";

vi.mock("../../functions/src/admin", () => {
  throw new Error("OAuth discovery must not load Firebase Admin");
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
