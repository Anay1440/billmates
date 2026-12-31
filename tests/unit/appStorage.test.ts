import { expect, it, vi } from "vitest";
import { measureAppFiles } from "../../apps/web/src/offline/appStorage";

const scope = "https://example.test/";
const name = "workbox-precache-v2-" + scope;

it("counts only the current PWA precache, using decoded file bytes", async () => {
  const open = vi.fn(async () => ({
    keys: async () => ["index.html", "main.js"],
    match: async (key: string) => new Response(key === "index.html" ? "₹" : "abc"),
  }));
  const caches = {
    keys: async () => [name, name + "other/", "workbox-runtime-" + scope],
    open,
  } as unknown as CacheStorage;
  expect(await measureAppFiles({ caches }, scope)).toBe(6);
  expect(open).toHaveBeenCalledExactlyOnceWith(name);
});

it("distinguishes an empty precache from blocked browser storage", async () => {
  const caches = { keys: async () => [] } as unknown as CacheStorage;
  expect(await measureAppFiles({ caches }, scope)).toBe(0);
  expect(await measureAppFiles({ get caches(): CacheStorage { throw new Error("blocked"); } }, scope)).toBeUndefined();
});
