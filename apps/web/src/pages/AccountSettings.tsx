import { CheckCircle2, LogOut, Trash2 } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import type { SettingsPageModel } from "./useSettingsPageModel";

export function AccountSettings({ model }: { model: SettingsPageModel }) {
  const {
    account,
    firebaseUser,
    deleteOpen,
    setDeleteOpen,
    deleteConfirmText,
    setDeleteConfirmText,
    deletePassword,
    setDeletePassword,
    deleteBusy,
    deleteError,
    setDeleteError,
    handleSignOut,
    handleDeleteAccountSubmit,
  } = model;
  return (
    <>
      <section
        aria-labelledby="settings-account-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6 space-y-5"
      >
        <div>
          <h1 id="settings-account-heading" className="text-base font-bold">
            Account
          </h1>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm">
              <div className="font-medium">{account.email ?? "Signed in"}</div>
              <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-[var(--bm-positive)]">
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>Email verified</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--bm-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              <LogOut size={16} />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        <div className="border-t border-[var(--bm-border)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--bm-negative)]">Delete account</h3>
              <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
                Deletes your credentials, profile and private expenses/receipts. Shared balances, comments and
                shared receipts remain visible to participants under “Deleted user”.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDeleteOpen((prev) => !prev);
                setDeleteError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-negative)] px-3.5 py-2 text-xs font-semibold text-[var(--bm-negative)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Delete account</span>
            </button>
          </div>

          {deleteOpen ? (
            <form
              onSubmit={handleDeleteAccountSubmit}
              className="mt-4 rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] p-4 space-y-3"
            >
              <p className="text-xs text-[var(--bm-text-muted)]">
                Note: Free-text descriptions, comments and receipt images may still contain identifying
                details, and previously downloaded copies cannot be erased remotely. Re-registering with the
                same email will start a fresh account with no prior history.
              </p>
              {deleteError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface)] px-3 py-2 text-xs text-[var(--bm-negative)]"
                >
                  {deleteError}
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="delete-confirm-input" className="block text-xs font-medium">
                    Type DELETE to confirm
                  </label>
                  <input
                    autoComplete="off"
                    id="delete-confirm-input"
                    type="search"
                    required
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="DELETE"
                    className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-xs"
                  />
                </div>
                {firebaseUser?.providerData.some((p) => p.providerId === "password") ? (
                  <div>
                    <label htmlFor="delete-reauth-password" className="block text-xs font-medium">
                      Current password (required if signed in &gt;5m ago)
                    </label>
                    <input
                      id="delete-reauth-password"
                      type="password"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder="Password"
                      className="mt-1 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-xs"
                    />
                  </div>
                ) : null}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteOpen(false)}
                  className="rounded-xl border border-[var(--bm-border)] px-3.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleteBusy || deleteConfirmText.trim() !== "DELETE"}
                  aria-busy={deleteBusy || undefined}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--bm-negative)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {deleteBusy ? <Spinner size={13} /> : null}
                  <span>{deleteBusy ? "Deleting…" : "Permanently delete account"}</span>
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </section>
    </>
  );
}
