import type { UserAccount } from "@billmates/schemas";

// Undefined means still loading. Only a server response can confirm a missing profile.
export function resolveAccountSnapshot(
  server: UserAccount | null | undefined,
  cache: UserAccount | null | undefined,
  listenerFailed: boolean,
) {
  if (server !== undefined) return server;
  if (cache || listenerFailed) return cache;
  return undefined;
}
