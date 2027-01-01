import {
  deleteAccountResultSchema,
  userAccountSchema,
  type CompleteOnboardingInput,
  type DeleteAccountInput,
  type DeleteAccountResult,
  type UpdateProfileInput,
  type UserAccount,
} from "@billmates/schemas";
import {
  GoogleAuthProvider,
  getRedirectResult,
  onIdTokenChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useCallback, useEffect, useRef, useState } from "react";
import { clearCachedHistory } from "../common/ledgerHistoryCache";
import { isStandaloneDisplayMode, setSessionHint } from "../common/sessionHint";
import { clearAvatarCache } from "../common/avatarCache";
import { clearPictureCache, hydratePictureCache, seedPictureCache } from "../common/usePictures";
import { getServices } from "../firebase";
import { clearOfflineDataForUser, loadUserSnapshot, saveUserSnapshot } from "../offline/db";
import { useTheme } from "./ThemeContext";
import { accountSyncState, resolveAccountSnapshot, shouldIgnoreMissingAccount } from "./accountSnapshot";
import { callBackend, formatFirebaseError } from "../common/authHelpers";
import { registerWithEmail, resendVerification, signInWithEmail } from "./emailAuth";
import { readRedirectPending, setRedirectPending } from "./redirectPending";

export function useAccountSession() {
  const { syncPreferences } = useTheme();
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  // Undefined while awaiting Firestore, null when the listener failed or found no profile.
  const [syncedUid, setSyncedUid] = useState<string | null>();
  const [accountLoading, setAccountLoading] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [redirectHomeOnSignOut, setRedirectHomeOnSignOut] = useState(false);
  // Holds a freshly onboarded uid until Firestore confirms the new document.
  const onboardedUidRef = useRef<string | null>(null);

  useEffect(() => {
    const { auth } = getServices();
    const pendingRedirect = readRedirectPending();
    let cancelled = false;
    let redirectDone = !pendingRedirect;
    let tokenSeen = false;
    let latestUser: User | null = null;

    if (pendingRedirect) {
      void getRedirectResult(auth)
        .then((result) => {
          if (cancelled || !result?.user) return;
          setSessionHint(true);
          setAuthError(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setAuthError(formatFirebaseError(err));
        })
        .finally(() => {
          setRedirectPending(false);
          redirectDone = true;
          if (!cancelled && tokenSeen) {
            setAuthLoading(false);
          }
        });
    }

    const unsubscribe = onIdTokenChanged(auth, (user) => {
      const sameSession = latestUser === user && tokenSeen;
      if (latestUser?.uid !== user?.uid) {
        onboardedUidRef.current = null;
        clearPictureCache();
        if (latestUser?.uid) {
          void clearAvatarCache();
        }
        if (user?.uid && user.emailVerified) {
          void hydratePictureCache(user.uid);
        }
      }
      latestUser = user;
      tokenSeen = true;
      setSessionHint(Boolean(user));
      setAccount((previous) => (previous?.uid === user?.uid ? previous : null));
      setFirebaseUser(user);
      const verified = Boolean(user?.emailVerified);
      setEmailVerified(verified);
      if (!sameSession || !verified) setSyncedUid(undefined);
      if (user && verified) {
        setRedirectHomeOnSignOut(false);
        if (!sameSession) setAccountLoading(true);
      } else {
        setAccount(null);
        setAccountLoading(false);
      }
      if (latestUser || redirectDone) {
        setAuthLoading(false);
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!firebaseUser || !emailVerified) {
      setAccount(null);
      setAccountLoading(false);
      return;
    }

    setAccountLoading(true);
    let cancelled = false;
    let cacheAccount: UserAccount | null | undefined;
    let serverAccount: UserAccount | null | undefined;
    let listenerFailed = false;
    const uid = firebaseUser.uid;

    const applyAccountState = () => {
      if (cancelled) return;
      const profile = resolveAccountSnapshot(serverAccount, cacheAccount, listenerFailed);
      if (profile === undefined) return;
      setAccount(profile);
      if (profile) {
        seedPictureCache(profile.uid, profile.avatarUrl ?? null);
        syncPreferences(profile.themeAccent, profile.appearanceMode);
      }
      setAccountLoading(false);
    };

    // Resolve immediately from the offline cache when available, then let the
    // authoritative Firestore snapshot take over once it arrives. This keeps
    // the ledger usable after an offline reload instead of waiting forever.
    void (async () => {
      let found: UserAccount | null = null;
      try {
        const cached = await loadUserSnapshot<unknown>(uid, "account");
        if (cached) {
          const parsed = userAccountSchema.safeParse(cached.data);
          if (parsed.success && parsed.data.uid === uid) found = parsed.data;
        }
      } catch {
        // Offline cache unavailable; fall through to Firestore.
      }
      if (cancelled || serverAccount !== undefined) return;
      cacheAccount = found;
      applyAccountState();
    })();

    const { db } = getServices();
    const userDocRef = doc(db, "users", uid);
    const unsubscribe = onSnapshot(
      userDocRef,
      { includeMetadataChanges: true },
      (snap) => {
        if (cancelled) return;
        // When offline, Firestore can emit an empty snapshot from its local
        // cache before it has ever seen the document. Ignore that so the
        // Dexie cache remains the fallback until a real server snapshot arrives.
        if (!snap.exists() && snap.metadata.fromCache) {
          return;
        }
        if (snap.exists()) {
          const parsed = userAccountSchema.safeParse(snap.data());
          if (parsed.success) {
            onboardedUidRef.current = null;
            serverAccount = parsed.data;
            void saveUserSnapshot(uid, "account", parsed.data).catch(() => undefined);
          } else {
            serverAccount = null;
          }
        } else {
          if (shouldIgnoreMissingAccount(onboardedUidRef.current, uid)) return;
          serverAccount = null;
        }
        if (!snap.metadata.fromCache) setSyncedUid(serverAccount?.uid ?? null);
        applyAccountState();
      },
      () => {
        if (cancelled) return;
        // A listener failure (e.g. offline) must not discard a cached account.
        listenerFailed = true;
        setSyncedUid(null);
        applyAccountState();
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [firebaseUser, emailVerified, syncPreferences]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const { auth } = getServices();
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    // iOS standalone PWAs frequently hang on signInWithPopup after passkey auth.
    if (isStandaloneDisplayMode()) {
      setRedirectPending(true);
      try {
        await signInWithRedirect(auth, provider);
      } catch (err) {
        setRedirectPending(false);
        throw err;
      }
      return;
    }
    await signInWithPopup(auth, provider);
  }, []);

  const refreshVerification = useCallback(async () => {
    const { auth } = getServices();
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    const verified = Boolean(auth.currentUser?.emailVerified);
    setFirebaseUser(auth.currentUser);
    setEmailVerified(verified);
    return verified;
  }, []);

  const signOutUser = useCallback(async () => {
    const { auth } = getServices();
    setSessionHint(false);
    setRedirectHomeOnSignOut(true);
    onboardedUidRef.current = null;
    clearCachedHistory();
    void clearAvatarCache();
    const uid = auth.currentUser?.uid;
    try {
      await signOut(auth);
      // A draft queued by a different tab has not been approved for deletion.
      if (uid) await clearOfflineDataForUser(uid, false).catch(() => undefined);
    } finally {
      setAccount(null);
    }
  }, []);

  const completeOnboarding = useCallback(
    async (input: CompleteOnboardingInput) => {
      const data = await callBackend<CompleteOnboardingInput, UserAccount>("completeOnboarding", input);
      const saved = userAccountSchema.parse(data);
      onboardedUidRef.current = saved.uid;
      setAccount(saved);
      setSyncedUid(saved.uid);
      syncPreferences(saved.themeAccent, saved.appearanceMode);
      await saveUserSnapshot(saved.uid, "account", saved).catch(() => undefined);
      return saved;
    },
    [syncPreferences],
  );

  const updateProfile = useCallback(
    async (input: UpdateProfileInput) => {
      const data = await callBackend<UpdateProfileInput, UserAccount>("updateProfile", input);
      const updated = userAccountSchema.parse(data);
      setAccount(updated);
      syncPreferences(updated.themeAccent, updated.appearanceMode);
      return updated;
    },
    [syncPreferences],
  );

  const deleteAccount = useCallback(async (input: DeleteAccountInput) => {
    const data = await callBackend<DeleteAccountInput, DeleteAccountResult>("deleteAccount", input);
    const parsed = deleteAccountResultSchema.parse(data);
    const { auth } = getServices();
    setSessionHint(false);
    setRedirectHomeOnSignOut(true);
    onboardedUidRef.current = null;
    clearCachedHistory();
    void clearAvatarCache();
    await signOut(auth).catch(() => undefined);
    setAccount(null);
    return parsed;
  }, []);

  return {
    authLoading,
    authError,
    clearAuthError,
    accountLoading,
    ...accountSyncState(syncedUid, account?.uid),
    firebaseUser,
    emailVerified,
    account,
    redirectHomeOnSignOut,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resendVerification,
    refreshVerification,
    signOutUser,
    completeOnboarding,
    updateProfile,
    deleteAccount,
  };
}
