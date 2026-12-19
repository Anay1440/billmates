/** True when running locally or against Firebase emulators without live config. */
export function isLocalBuild(): boolean {
  return import.meta.env.MODE !== "production" || !import.meta.env.VITE_FIREBASE_CONFIG;
}

/** Host the browser uses to reach local Firebase emulators. */
export function emulatorHost(hostname: string): string {
  return hostname &&
    hostname !== "localhost" &&
    hostname !== "::1" &&
    hostname !== "[::1]"
    ? hostname
    : "127.0.0.1";
}
