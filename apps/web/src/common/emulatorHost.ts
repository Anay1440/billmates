/** Host the browser uses to reach local Firebase emulators. */
export function emulatorHost(hostname: string): string {
  return hostname &&
    hostname !== "localhost" &&
    hostname !== "::1" &&
    hostname !== "[::1]"
    ? hostname
    : "127.0.0.1";
}
