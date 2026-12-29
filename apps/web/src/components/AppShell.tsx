import {
  type ExpenseRecord,
  type FriendshipRecord,
  type GroupSummary,
  type GuestRecord,
  type RecurringExpenseRecord,
  type ScopeType,
  type UserAccount,
} from "@billmates/schemas";
import { Activity, CloudOff, Home, Plus, RefreshCw, UserPlus, Users } from "lucide-react";
import { useCallback, useState } from "react";
import { Link, NavLink, Navigate, Outlet, matchPath, useOutletContext } from "react-router";
import { type PendingExpenseDraft } from "../offline/db";
import { AddExpenseSheet } from "./AddExpenseSheet";
import { ExpenseUndoToast, type SavedExpenseUndoTarget } from "./ExpenseUndoToast";
import { MobileInstallLink } from "./MobileInstallLink";
import { PendingSyncStatus } from "./PendingSyncStatus";
import { ShellNavigation } from "./ShellNavigation";
import { BillMatesLogo } from "../common/BillMatesLogo";
import { UserAvatar } from "../common/UserAvatar";
import { useAuth } from "../context/AuthContext";
import { useDevicePush } from "../pwa/useDevicePush";
import { useOffline } from "../offline/OfflineContext";
import type { StartupHome } from "../offline/useStartupHome";
import { useShellSession } from "./useShellSession";

export interface AddExpenseLaunchOptions {
  readonly groupId?: string | null;
  readonly scopeType?: ScopeType | null;
  readonly counterpartyId?: string | null;
  readonly duplicateSource?: ExpenseRecord | null;
  readonly editingExpense?: ExpenseRecord | null;
  readonly editingDraft?: PendingExpenseDraft | null;
  readonly editingSchedule?: RecurringExpenseRecord | null;
  readonly trigger?: HTMLElement | null;
  readonly onExpenseSaved?: (expense: ExpenseRecord) => void;
  readonly onCancel?: () => void;
}

export interface AppShellContext {
  account: UserAccount;
  preview: StartupHome | null;
  push: ReturnType<typeof useDevicePush>;
  groups: readonly GroupSummary[];
  groupsLoading: boolean;
  friends: readonly FriendshipRecord[];
  guests: readonly GuestRecord[];
  openAddExpense: (
    groupIdOrOptions?: string | null | AddExpenseLaunchOptions,
    trigger?: HTMLElement | null,
  ) => void;
}

export function useAppShell(): AppShellContext {
  return useOutletContext<AppShellContext>();
}

export function AppShell() {
  const { firebaseUser } = useAuth();
  const { startup: preview } = useOffline();
  return <SessionShell key={firebaseUser?.uid ?? preview?.account.uid} preview={preview} />;
}
function SessionShell({ preview }: { preview: StartupHome | null }) {
  const { refreshing } = useOffline();
  const {
    location,
    mainRef,
    view,
    authLoading,
    accountLoading,
    firebaseUser,
    emailVerified,
    account: confirmed,
    redirectHomeOnSignOut,
    groups,
    groupsLoading,
    friends,
    guests,
    sheetOpen,
    sheetGroupId,
    sheetScopeType,
    sheetCounterpartyId,
    duplicateSource,
    editingExpense,
    editingDraft,
    editingSchedule,
    isOnline,
    lastSyncAt,
    pendingDrafts,
    syncing,
    storageWarning,
    syncNow,
    onCancelRef,
    onExpenseSavedRef,
    openAddExpense,
    closeAddExpense,
  } = useShellSession(preview?.groups);
  const account = confirmed ?? preview?.account;
  const push = useDevicePush(confirmed?.uid, confirmed?.pushOptIn === true);
  const [undoTarget, setUndoTarget] = useState<SavedExpenseUndoTarget | null>(null);
  const clearUndo = useCallback(() => setUndoTarget(null), []);
  if (!preview && (authLoading || (accountLoading && !account))) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)] text-sm text-[var(--bm-text-muted)]">
        Loading your ledger…
      </div>
    );
  }

  const nextParam = encodeURIComponent(location.pathname + location.search);

  if (!preview && !firebaseUser) {
    return <Navigate to={redirectHomeOnSignOut ? "/" : `/auth?next=${nextParam}`} replace />;
  }
  if (!preview && !emailVerified) {
    return <Navigate to={`/verify-email?next=${nextParam}`} replace />;
  }
  if (!account) {
    return <Navigate to={`/onboarding?next=${nextParam}`} replace />;
  }

  const groupId = matchPath("/app/groups/:groupId/*", location.pathname)?.params.groupId;
  const currentGroup = groups.find((g) => g.groupId === groupId);

  const navItems = [
    { to: "/app/home", label: "Home", icon: Home },
    { to: "/app/groups", label: "Groups", icon: Users },
    { to: "/app/friends", label: "Friends", icon: UserPlus },
    { to: "/app/activity", label: "Activity", icon: Activity },
  ];

  return (
    <div className="min-h-screen bg-[var(--bm-bg)] text-[var(--bm-text)] md:flex">
      {/* Desktop sidebar */}
      <aside
        aria-label="Desktop sidebar"
        className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-[var(--bm-border)] md:bg-[var(--bm-surface)] md:p-4"
      >
        <div className="flex items-center justify-between px-2 py-2">
          <Link
            to="/app/home"
            className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-[var(--bm-text)]"
          >
            <BillMatesLogo size={36} />
            <span>BillMates</span>
          </Link>
        </div>

        <button
          type="button"
          onClick={(event) => openAddExpense(currentGroup?.groupId ?? null, event.currentTarget)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
          style={{
            backgroundColor: "var(--bm-accent)",
            color: "var(--bm-on-accent)",
          }}
        >
          <Plus size={18} aria-hidden="true" />
          <span>Add expense</span>
        </button>

        <nav aria-label="Desktop navigation" className="mt-6 flex-1 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                    isActive
                      ? "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                      : "text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-text)]"
                  }`
                }
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <NavLink
          to="/app/settings"
          className={({ isActive }) =>
            `mt-4 flex items-center gap-3 rounded-xl border p-2.5 transition-colors ${
              isActive
                ? "border-[var(--bm-accent)] bg-[var(--bm-accent-soft)]"
                : "border-[var(--bm-border)] bg-[var(--bm-surface)] hover:bg-[var(--bm-surface-subtle)]"
            }`
          }
        >
          <UserAvatar displayName={account.displayName} avatarUrl={account.avatarUrl} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-[var(--bm-text)]">{account.displayName}</div>
            <div className="truncate text-xs text-[var(--bm-text-muted)]">@{account.username}</div>
          </div>
        </NavLink>
      </aside>

      {/* Main content area */}
      <div className="flex min-h-screen flex-1 flex-col">
        {/* Mobile top header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] md:hidden">
          <Link
            to="/app/home"
            className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-[var(--bm-text)]"
          >
            <BillMatesLogo size={32} />
            <span>BillMates</span>
          </Link>
          <div className="flex items-center gap-2">
            <MobileInstallLink />
            <Link to="/app/settings" aria-label="Profile and settings" className="rounded-full p-0.5">
              <UserAvatar displayName={account.displayName} avatarUrl={account.avatarUrl} size="sm" />
            </Link>
          </div>
        </header>

        <main
          ref={mainRef}
          tabIndex={-1}
          className="outline-none mx-auto w-full max-w-5xl flex-1 px-4 py-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 md:py-8 md:pb-10"
        >
          {!isOnline || pendingDrafts.length > 0 || storageWarning ? (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                {!isOnline ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--bm-text)]">
                    <CloudOff size={14} aria-hidden="true" />
                    <span>Offline</span>
                  </span>
                ) : null}
                {refreshing && <span>Refreshing saved data…</span>}
                {lastSyncAt ? (
                  <span className="text-[var(--bm-text-muted)]">
                    Last synced {new Date(lastSyncAt).toLocaleTimeString()}
                  </span>
                ) : null}
                <PendingSyncStatus drafts={pendingDrafts} uid={account.uid} />
                {storageWarning ? (
                  <span className="font-semibold text-[var(--bm-negative)]">{storageWarning}</span>
                ) : null}
              </div>
              {isOnline && pendingDrafts.some((d) => d.status === "pending") ? (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void syncNow(true)}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--bm-accent)] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw size={12} className={syncing ? "animate-spin" : ""} aria-hidden="true" />
                  <span>{syncing ? "Syncing…" : "Sync now"}</span>
                </button>
              ) : null}
            </div>
          ) : null}

          <Outlet
            key={view}
            context={{
              account,
              preview,
              push,
              groups: preview?.groups ?? groups,
              groupsLoading: !preview && groupsLoading,
              friends,
              guests,
              openAddExpense,
            }}
          />
        </main>
      </div>

      {/* Mobile bottom navigation in exact required order: Home, Groups, +, Friends, Activity */}
      <ShellNavigation currentGroup={currentGroup} openAddExpense={openAddExpense} />
      {sheetOpen && (
        <AddExpenseSheet
          duplicateSource={duplicateSource}
          open={sheetOpen}
          accountUid={account.uid}
          accountName={account.displayName}
          claimedGuestIds={account.claimedGuestIds}
          defaultCurrency={account.defaultCurrency}
          customCategories={account.customCategories}
          groups={groups}
          friends={friends}
          guests={guests}
          initialGroupId={sheetGroupId}
          initialScopeType={sheetScopeType}
          initialCounterpartyId={sheetCounterpartyId}
          editingExpense={editingExpense}
          editingDraft={editingDraft}
          editingSchedule={editingSchedule}
          onClose={closeAddExpense}
          onSaved={(expense, operationId) => {
            onCancelRef.current = null;
            if (expense) onExpenseSavedRef.current?.(expense);
            if (operationId) {
              setUndoTarget({ operationId, description: expense?.description ?? "expense" });
            }
          }}
        />
      )}
      <ExpenseUndoToast target={undoTarget} onClear={clearUndo} />
    </div>
  );
}
