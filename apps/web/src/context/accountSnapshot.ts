import type { UserAccount } from "@billmates/schemas";

export function accountSyncState(syncedUid: string | null | undefined, accountUid?: string) {
  return {
    accountSynced: !!syncedUid && syncedUid === accountUid,
    accountRefreshing: syncedUid === undefined,
  };
}

export function shouldIgnoreMissingAccount(
  pendingOnboardedUid: string | null,
  uid: string,
) {
  return pendingOnboardedUid === uid;
}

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
