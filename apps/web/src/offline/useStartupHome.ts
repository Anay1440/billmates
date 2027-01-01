import {
  balanceRecordSchema,
  groupSummarySchema,
  userAccountSchema,
} from "@billmates/schemas";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import {
  hasSessionHint,
  SESSION_HINT_KEY,
} from "../common/sessionHint";
import { readRedirectPending } from "../context/redirectPending";
import { getServices } from "../firebase";
import { loadUserSnapshot } from "./db";
import { hydratePictureCache, seedPictureCache } from "../common/usePictures";

// Firebase Auth reloads the user over the network before its first observer
// callback. Read only the local identity for offline access. If the SDK changes its
// persistence layout, skip cached startup and wait for the normal auth flow.
function persistedUid(): Promise<string | null> {
  const { auth } = getServices();
  const key = `firebase:authUser:${auth.app.options.apiKey}:${auth.app.name}`;
  return new Promise((resolve) => {
    const open = indexedDB.open("firebaseLocalStorageDb");
    open.onupgradeneeded = () => open.transaction?.abort();
    open.onerror = open.onblocked = () => resolve(null);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const store = "firebaseLocalStorage";
        const request = db.transaction(store).objectStore(store).get(key);
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          const user = request.result?.value;
          resolve(
            user?.emailVerified === true && typeof user.uid === "string"
              ? user.uid
              : null,
          );
        };
      } catch {
        resolve(null);
      } finally {
        db.close();
      }
    };
  });
}

export function parseHomeSnapshot(
  uid: string,
  profile: unknown,
  groups: unknown,
  balances: unknown,
) {
  const account = userAccountSchema.safeParse(profile);
  if (
    !account.success ||
    account.data.uid !== uid ||
    account.data.accountStatus !== "active"
  )
    return null;
  const savedGroups = groupSummarySchema.array().safeParse(groups);
  const savedBalances = balanceRecordSchema.array().safeParse(balances);
  if (!savedGroups.success || !savedBalances.success)
    return null;
  if (
    savedGroups.data.some((group) => !group.memberUids.includes(uid)) ||
    savedBalances.data.some(
      (balance) => !balance.authorizedUids.includes(uid),
    )
  )
    return null;
  return {
    account: account.data,
    groups: savedGroups.data,
    balances: savedBalances.data,
  };
}

export type StartupHome = NonNullable<ReturnType<typeof parseHomeSnapshot>>;

async function readHome() {
  const uid = await persistedUid();
  if (!uid) return null;
  const [account, groups, balances] = await Promise.all(
    ["account", "groups", "home_balances"].map((key) =>
      loadUserSnapshot<unknown>(uid, key),
    ),
  );
  const parsed = parseHomeSnapshot(
    uid,
    account?.data,
    groups?.data,
    balances?.data,
  );
  if (parsed) {
    seedPictureCache(parsed.account.uid, parsed.account.avatarUrl ?? null);
    await hydratePictureCache(uid);
  }
  return parsed;
}

export function selectStartupHome(
  saved: StartupHome | null,
  authLoading: boolean,
  verifiedUid: string | undefined,
) {
  return authLoading || verifiedUid === saved?.account.uid ? saved : null;
}

export function useStartupHome(loading: boolean) {
  const { pathname } = useLocation();
  const [saved, setSaved] = useState<StartupHome | null>(null);
  const eligible = loading && pathname.startsWith("/app/");
  useEffect(() => {
    if (!eligible || !hasSessionHint() || readRedirectPending()) {
      setSaved(null);
      return;
    }
    let cancelled = false;
    function invalidate(event: StorageEvent) {
      if (event.key === null || event.key === SESSION_HINT_KEY) {
        cancelled = true;
        setSaved(null);
      }
    }
    window.addEventListener("storage", invalidate);
    void readHome()
      .then((home) => {
        if (!cancelled && hasSessionHint()) setSaved(home);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", invalidate);
    };
  }, [eligible]);
  return eligible ? saved : null;
}
