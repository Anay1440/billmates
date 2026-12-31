import { getServices } from "../firebase";
import type { AttachmentContentType, CreateExpenseInput, ScopeType } from "@billmates/schemas";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { selectStartupHome, useStartupHome, type StartupHome } from "./useStartupHome";
import { useAuth } from "../context/AuthContext";
import {
  clearOfflineDataForUser,
  getLatestSyncTimestamp,
  listPendingDraftsForUser,
  offlineDb,
  saveUserSnapshot,
  type PendingExpenseDraft,
} from "./db";
import { estimateStorageWarning, requestBackgroundSync, syncPendingDraftsForUser } from "./syncEngine";

export interface QueueOfflineExpenseInput {
  readonly payload: CreateExpenseInput;
  readonly displaySummary: {
    readonly description: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly scopeType: ScopeType;
    readonly groupId: string | null;
    readonly groupName: string | null;
    readonly participantNames: string[];
    readonly provisionalNetMinor: number;
  };
  readonly files?: ReadonlyArray<{
    readonly uploadId: string;
    readonly fileName: string;
    readonly contentType: AttachmentContentType;
    readonly blob: Blob;
  }>;
}

interface OfflineContextValue {
  readonly startup: StartupHome | null;
  readonly refreshing: boolean;
  readonly isOnline: boolean;
  readonly lastSyncAt: string | null;
  readonly pendingDrafts: readonly PendingExpenseDraft[];
  readonly syncing: boolean;
  readonly storageWarning: string | null;
  readonly refreshDrafts: () => Promise<void>;
  readonly recordSnapshot: (key: string, data: unknown, generation?: string) => Promise<void>;
  readonly queueOfflineExpense: (input: QueueOfflineExpenseInput) => Promise<PendingExpenseDraft>;
  readonly retryNeedsReviewDraft: (localId: string) => Promise<void>;
  readonly discardDraft: (localId: string) => Promise<void>;
  readonly clearCurrentUserOfflineData: () => Promise<void>;
  readonly syncNow: (force?: boolean) => Promise<void>;
}

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: ReactNode }) {
  const {
    account, firebaseUser, createExpense, createAttachmentUpload,
    authLoading, accountLoading, accountSynced, accountRefreshing, emailVerified,
  } = useAuth();
  const saved = useStartupHome(authLoading || (accountLoading && !account));
  const startup = selectStartupHome(saved, authLoading, emailVerified ? firebaseUser?.uid : undefined);
  const [connected, setConnected] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [pendingDrafts, setPendingDrafts] = useState<PendingExpenseDraft[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const syncInFlightRef = useRef<Promise<void> | null>(null);

  const confirmedUid = account && firebaseUser?.uid === account.uid ? account.uid : null;
  const currentUid = confirmedUid ?? startup?.account.uid ?? null;
  // Browser connectivity alone does not mean Firebase has restored this session.
  const isOnline = connected && accountSynced && !!confirmedUid;
  const refreshing = connected && accountRefreshing && !!currentUid;

  const refreshDrafts = useCallback(async () => {
    if (!currentUid) {
      setPendingDrafts([]);
      setLastSyncAt(null);
      return;
    }
    const snapshot = await Promise.all([
      listPendingDraftsForUser(currentUid),
      getLatestSyncTimestamp(currentUid),
      estimateStorageWarning(),
    ]).catch(() => null);
    if (!snapshot) {
      setStorageWarning("Can’t access offline storage. Check your browser settings before working offline.");
      return;
    }
    const [drafts, latestSync, warn] = snapshot;
    const active = getServices().auth.currentUser;
    if (active && active.uid !== currentUid) return;
    setPendingDrafts(drafts);
    setLastSyncAt(latestSync);
    setStorageWarning(warn);
  }, [currentUid]);

  const syncNow = useCallback(
    async (force = false) => {
      if (!accountSynced || !currentUid || firebaseUser?.uid !== currentUid) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (syncInFlightRef.current) return syncInFlightRef.current;
      setSyncing(true);
      try {
        syncInFlightRef.current = syncPendingDraftsForUser(
          {
            uid: currentUid,
            isCurrentUser: () => getServices().auth.currentUser?.uid === currentUid,
            getIdToken: () => firebaseUser.getIdToken(),
            createExpense,
            createAttachmentUpload,
          },
          force,
        ).then(() => undefined);
        await syncInFlightRef.current;
      } catch {
        setStorageWarning("Couldn’t check pending expenses. Reopen BillMates to try again.");
      } finally {
        syncInFlightRef.current = null;
        setSyncing(false);
        await refreshDrafts();
      }
    },
    [accountSynced, currentUid, firebaseUser, createExpense, createAttachmentUpload, refreshDrafts],
  );

  useEffect(() => {
    void refreshDrafts();
    if (currentUid && isOnline) {
      void syncNow(false);
    }
  }, [currentUid, isOnline, refreshDrafts, syncNow]);

  useEffect(() => {
    const onOnline = () => {
      setConnected(true);
      void syncNow(true);
    };
    const onOffline = () => {
      setConnected(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void syncNow(false);
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [syncNow]);

  // Periodically retry pending items waiting for exponential backoff.
  useEffect(() => {
    if (!currentUid || !isOnline) return;
    const hasPending = pendingDrafts.some((d) => d.status === "pending" || d.status === "syncing");
    if (!hasPending) return;
    const timer = window.setInterval(() => {
      void syncNow(false);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [currentUid, isOnline, pendingDrafts, syncNow]);

  const recordSnapshot = useCallback(
    async (key: string, data: unknown, generation?: string) => {
      if (!currentUid || getServices().auth.currentUser?.uid !== currentUid) return;
      try {
        const ts = await saveUserSnapshot(currentUid, key, data, generation);
        setLastSyncAt(ts);
      } catch (err) {
        if (err instanceof Error && err.name === "QuotaExceededError") {
          setStorageWarning("Browser storage quota exceeded; offline cache could not be updated.");
        }
      }
    },
    [currentUid],
  );

  const queueOfflineExpense = useCallback(
    async (input: QueueOfflineExpenseInput): Promise<PendingExpenseDraft> => {
      if (!currentUid) {
        throw new Error("Sign in to save offline drafts.");
      }
      const localId = `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const draft: PendingExpenseDraft = {
        localId,
        uid: currentUid,
        payload: input.payload,
        displaySummary: input.displaySummary,
        attachments: (input.files ?? []).map((f) => ({
          uploadId: f.uploadId,
          fileName: f.fileName,
          contentType: f.contentType,
          sizeBytes: f.blob.size,
          blob: f.blob,
          status: "pending",
        })),
        status: "pending",
        attempts: 0,
        lastError: null,
        nextRetryAtMs: Date.now(),
        confirmedExpenseId: null,
        createdAt: new Date().toISOString(),
      };
      try {
        await offlineDb.pendingExpenses.put(draft);
      } catch (err) {
        if (err instanceof Error && err.name === "QuotaExceededError") {
          setStorageWarning("Insufficient storage to save this draft offline. Free space and retry.");
        }
        throw err;
      }
      void requestBackgroundSync();
      await refreshDrafts();
      return draft;
    },
    [currentUid, refreshDrafts],
  );

  const retryNeedsReviewDraft = useCallback(
    async (localId: string) => {
      if (!currentUid) return;
      const existing = await offlineDb.pendingExpenses.get(localId);
      if (!existing || existing.uid !== currentUid) return;
      await offlineDb.pendingExpenses.update(localId, {
        status: "pending",
        nextRetryAtMs: Date.now(),
        lastError: null,
      });
      await refreshDrafts();
      await syncNow(true);
    },
    [currentUid, refreshDrafts, syncNow],
  );

  const discardDraft = useCallback(
    async (localId: string) => {
      if (!currentUid) return;
      const existing = await offlineDb.pendingExpenses.get(localId);
      if (!existing || existing.uid !== currentUid) return;
      await offlineDb.pendingExpenses.delete(localId);
      await refreshDrafts();
    },
    [currentUid, refreshDrafts],
  );

  const clearCurrentUserOfflineData = useCallback(async () => {
    if (!currentUid) return;
    await clearOfflineDataForUser(currentUid);
    setPendingDrafts([]);
    setLastSyncAt(null);
  }, [currentUid]);

  const value = useMemo<OfflineContextValue>(
    () => ({
      startup,
      refreshing,
      isOnline,
      lastSyncAt,
      pendingDrafts: pendingDrafts.filter((d) => d.uid === currentUid),
      syncing,
      storageWarning,
      refreshDrafts,
      recordSnapshot,
      queueOfflineExpense,
      retryNeedsReviewDraft,
      discardDraft,
      clearCurrentUserOfflineData,
      syncNow,
    }),
    [
      startup,
      refreshing,
      isOnline,
      lastSyncAt,
      pendingDrafts,
      currentUid,
      syncing,
      storageWarning,
      refreshDrafts,
      recordSnapshot,
      queueOfflineExpense,
      retryNeedsReviewDraft,
      discardDraft,
      clearCurrentUserOfflineData,
      syncNow,
    ],
  );

  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

export function useOffline(): OfflineContextValue {
  const ctx = useContext(OfflineContext);
  if (!ctx) {
    throw new Error("useOffline must be used within OfflineProvider");
  }
  return ctx;
}
