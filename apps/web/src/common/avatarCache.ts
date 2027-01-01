export const AVATAR_CACHE_NAME = "billmates-avatars";
export const PROFILE_PICTURES_SNAPSHOT_KEY = "profile_pictures";

export interface AvatarCacheUsage {
  readonly bytes: number;
  readonly count: number;
  readonly hasOpaque: boolean;
}

export function isCacheableAvatarUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      (url.hostname === "firebasestorage.googleapis.com" || url.port === "9199") &&
      (url.pathname.includes("/o/avatars%2F") || url.pathname.includes("/o/avatars/"))
    );
  } catch {
    return false;
  }
}

export async function measureAvatarCache(
  source: Pick<Window, "caches">,
): Promise<AvatarCacheUsage | undefined> {
  try {
    const storage = source.caches;
    if (!storage) return undefined;
    const names = await storage.keys();
    if (!names.includes(AVATAR_CACHE_NAME)) {
      return { bytes: 0, count: 0, hasOpaque: false };
    }
    const cache = await storage.open(AVATAR_CACHE_NAME);
    const requests = await cache.keys();
    let bytes = 0;
    let count = 0;
    let hasOpaque = false;
    for (const request of requests) {
      const response = await cache.match(request);
      if (!response) continue;
      count += 1;
      if (response.type === "opaque") {
        hasOpaque = true;
        continue;
      }
      bytes += (await response.blob()).size;
    }
    return { bytes, count, hasOpaque };
  } catch {
    return undefined;
  }
}

export async function clearAvatarCache(
  source: Pick<Window, "caches"> | undefined = typeof window !== "undefined" ? window : undefined,
): Promise<void> {
  try {
    const storage = source?.caches;
    if (!storage) return;
    await storage.delete(AVATAR_CACHE_NAME);
  } catch {
    // Cache Storage may be unavailable or restricted; never block sign-out or cleanup.
  }
}
