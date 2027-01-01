import { describe, expect, it, vi } from "vitest";
import {
  AVATAR_CACHE_NAME,
  clearAvatarCache,
  isCacheableAvatarUrl,
  measureAvatarCache,
} from "../../apps/web/src/common/avatarCache";

describe("avatarCache", () => {
  it("matches only Firebase Storage avatar download URLs", () => {
    expect(
      isCacheableAvatarUrl(
        "https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/avatars%2Fusers%2Fu1%2Fv1.jpg?alt=media&token=t",
      ),
    ).toBe(true);
    expect(
      isCacheableAvatarUrl(
        "http://127.0.0.1:9199/v0/b/demo-billmates.appspot.com/o/avatars/groups/g1/v2.jpg?alt=media&token=t",
      ),
    ).toBe(true);
    expect(
      isCacheableAvatarUrl(
        "https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/receipts%2Fu1%2Fr1.jpg?alt=media&token=t",
      ),
    ).toBe(false);
    expect(isCacheableAvatarUrl("https://lh3.googleusercontent.com/a/avatar")).toBe(false);
    expect(isCacheableAvatarUrl("not a url")).toBe(false);
  });

  it("returns zero usage without opening a missing cache", async () => {
    const open = vi.fn();
    const caches = { keys: async () => ["other-cache"], open } as unknown as CacheStorage;
    expect(await measureAvatarCache({ caches })).toEqual({
      bytes: 0,
      count: 0,
      hasOpaque: false,
    });
    expect(open).not.toHaveBeenCalled();
  });

  it("measures decoded bytes and handles opaque entries without failing", async () => {
    const opaqueResponse = { type: "opaque" } as unknown as Response;
    const open = vi.fn(async () => ({
      keys: async () => ["a.jpg", "b.jpg"],
      match: async (key: string) =>
        key === "a.jpg" ? new Response("hello") : opaqueResponse,
    }));
    const caches = {
      keys: async () => [AVATAR_CACHE_NAME],
      open,
    } as unknown as CacheStorage;
    expect(await measureAvatarCache({ caches })).toEqual({
      bytes: 5,
      count: 2,
      hasOpaque: true,
    });
  });

  it("returns undefined when Cache Storage is unavailable or throws", async () => {
    expect(
      await measureAvatarCache({
        get caches(): CacheStorage {
          throw new Error("blocked");
        },
      }),
    ).toBeUndefined();
  });

  it("deletes the avatar cache bucket and ignores errors", async () => {
    const deleteCache = vi.fn().mockResolvedValue(true);
    await clearAvatarCache({ caches: { delete: deleteCache } as unknown as CacheStorage });
    expect(deleteCache).toHaveBeenCalledWith(AVATAR_CACHE_NAME);

    const failingDelete = vi.fn().mockRejectedValue(new Error("blocked"));
    await expect(
      clearAvatarCache({ caches: { delete: failingDelete } as unknown as CacheStorage }),
    ).resolves.toBeUndefined();
  });
});
