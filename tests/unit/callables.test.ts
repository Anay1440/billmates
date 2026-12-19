import { afterEach, expect, it, vi } from "vitest";
import { checkCallables } from "../../scripts/callables";

const origin = "https://example.web.app";
const functions = {
  removeGuest: { __endpoint: { callableTrigger: {} } },
  processRecurringExpenses: { __endpoint: {} },
  health: { __endpoint: {} },
};
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

it("preflights only callable exports using the primary site origin", async () => {
  const request = vi
    .fn()
    .mockResolvedValue(new Response(null, { status: 204, headers }));
  vi.stubGlobal("fetch", request);
  expect(await checkCallables(functions, "example-project", origin)).toBe(1);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    "https://asia-south1-example-project.cloudfunctions.net/removeGuest",
    expect.objectContaining({
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    }),
  );
});

it.each([
  [403, {}, "403"],
  [
    204,
    { ...headers, "Access-Control-Allow-Origin": "https://other.web.app" },
    "blocks https",
  ],
  [204, { ...headers, "Access-Control-Allow-Methods": "GET" }, "blocks POST"],
  [
    204,
    { ...headers, "Access-Control-Allow-Headers": "Content-Type" },
    "blocks authorization",
  ],
] as const)(
  "rejects inaccessible callables (%s, %j)",
  async (status, responseHeaders, message) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(null, { status, headers: responseHeaders }),
        ),
    );
    await expect(
      checkCallables(functions, "example-project", origin),
    ).rejects.toThrow(new RegExp("removeGuest.*" + message));
  },
);

it("fails closed when discovery returns no callable exports", async () => {
  await expect(checkCallables({}, "example-project", origin)).rejects.toThrow(
    "No callable",
  );
});
