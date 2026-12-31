// Workbox names its precache after the service worker scope. Only measure
// this app's offline files, including revisions staged for a waiting update.
export async function measureAppFiles(source: Pick<Window, "caches">, scope: string) {
  try {
    const storage = source.caches;
    if (!storage) return;
    const names = (await storage.keys()).filter(name =>
      /^workbox-precache-v\d+-/.test(name) && name.endsWith("-" + scope));
    let bytes = 0;
    for (const name of names) {
      const cache = await storage.open(name);
      // Read one response at a time, without touching the network.
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        if (!response || response.type === "opaque") return;
        bytes += (await response.blob()).size;
      }
    }
    return bytes;
  } catch {
    // Cache Storage may be restricted even when IndexedDB works.
    return undefined;
  }
}
