import { afterEach, beforeEach, expect, it, vi } from "vitest";

const originalEmulator = process.env.FIRESTORE_EMULATOR_HOST;
const originalProject = process.env.GCLOUD_PROJECT;

beforeEach(() => {
  vi.resetModules();
  delete process.env.FIRESTORE_EMULATOR_HOST;
  process.env.GCLOUD_PROJECT = "demo-billmates";
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalEmulator === undefined) delete process.env.FIRESTORE_EMULATOR_HOST;
  else process.env.FIRESTORE_EMULATOR_HOST = originalEmulator;
  if (originalProject === undefined) delete process.env.GCLOUD_PROJECT;
  else process.env.GCLOUD_PROJECT = originalProject;
});

it("caches and deduplicates metadata server access tokens", async () => {
  const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    expect(url).toBe(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    );
    expect(init?.headers).toEqual({ "Metadata-Flavor": "Google" });
    return new Response(
      JSON.stringify({ access_token: "meta-token-1", expires_in: 3600 }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });
  vi.stubGlobal("fetch", fetchMock);

  const { prepareRestAuth } = await import("../../functions/src/mcp/firestoreRest");
  const [first, second] = await Promise.all([prepareRestAuth(), prepareRestAuth()]);
  expect(first.authHeader).toBe("Bearer meta-token-1");
  expect(second.authHeader).toBe("Bearer meta-token-1");
  expect(first.baseUrl).toBe(
    "https://firestore.googleapis.com/v1/projects/demo-billmates/databases/(default)/documents",
  );
  // Warm call reuses cached token without hitting metadata server again.
  const third = await prepareRestAuth();
  expect(third.authHeader).toBe("Bearer meta-token-1");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("decodes REST documents, preserves batchGet order, handles 404 and patches strings", async () => {
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
  const prefix = "projects/demo-billmates/databases/(default)/documents";
  const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/oauthAccessTokens/missing")) {
      return new Response("{}", { status: 404 });
    }
    if (url.endsWith("/oauthAccessTokens/present")) {
      return new Response(
        JSON.stringify({
          name: `${prefix}/oauthAccessTokens/present`,
          fields: {
            uid: { stringValue: "u1" },
            grantId: { stringValue: "g1" },
            expiresAtMs: { integerValue: "1900000000000" },
            scopes: { arrayValue: { values: [{ stringValue: "mcp:read" }] } },
            active: { booleanValue: true },
            lastUsedAt: { nullValue: null },
          },
        }),
        { status: 200 },
      );
    }
    if (url.endsWith(":batchGet")) {
      // Return reversed order and one missing document.
      return new Response(
        JSON.stringify([
          { missing: `${prefix}/users/u1` },
          {
            found: {
              name: `${prefix}/mcpConnections/g1`,
              fields: { status: { stringValue: "active" } },
            },
          },
        ]),
        { status: 200 },
      );
    }
    if (init?.method === "PATCH") {
      expect(url).toContain("updateMask.fieldPaths=lastUsedAt");
      expect(JSON.parse(String(init.body))).toEqual({
        fields: { lastUsedAt: { stringValue: "2026-12-23T00:00:00.000Z" } },
      });
      return new Response("{}", { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);

  const {
    prepareRestAuth,
    restBatchGetDocuments,
    restGetDocument,
    restPatchStringField,
  } = await import("../../functions/src/mcp/firestoreRest");
  const ctx = await prepareRestAuth();
  expect(ctx.authHeader).toBe("Bearer owner");
  expect(ctx.baseUrl).toBe(`http://127.0.0.1:8080/v1/${prefix}`);

  expect(await restGetDocument(ctx, "oauthAccessTokens", "missing")).toBeNull();
  expect(await restGetDocument(ctx, "oauthAccessTokens", "present")).toEqual({
    uid: "u1",
    grantId: "g1",
    expiresAtMs: 1900000000000,
    scopes: ["mcp:read"],
    active: true,
    lastUsedAt: null,
  });
  const [grant, user] = await restBatchGetDocuments(ctx, [
    { collection: "mcpConnections", docId: "g1" },
    { collection: "users", docId: "u1" },
  ]);
  expect(grant).toEqual({ status: "active" });
  expect(user).toBeNull();

  await restPatchStringField(ctx, "mcpConnections", "g1", "lastUsedAt", "2026-12-23T00:00:00.000Z");
});
