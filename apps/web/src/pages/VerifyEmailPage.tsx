import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { MailCheck, RefreshCw, LogOut } from "lucide-react";
import { ActionIcon, Spinner } from "../common/ActionButton";
import { formatFirebaseError, useAuth } from "../context/AuthContext";

export function VerifyEmailPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get("next") || "/app/home";

  const {
    authLoading,
    firebaseUser,
    emailVerified,
    account,
    resendVerification,
    refreshVerification,
    signOutUser,
  } = useAuth();

  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"refresh" | "resend" | "signout" | null>(null);
  const busy = busyAction !== null;

  useEffect(() => {
    if (authLoading) return;
    if (!firebaseUser) {
      navigate(`/auth?next=${encodeURIComponent(nextPath)}`, {
        replace: true,
      });
      return;
    }
    if (emailVerified) {
      navigate(
        account
          ? nextPath
          : `/onboarding?next=${encodeURIComponent(nextPath)}`,
        { replace: true },
      );
    }
  }, [authLoading, firebaseUser, emailVerified, account, navigate, nextPath]);

  async function handleRefresh() {
    setError(null);
    setStatus(null);
    setBusyAction("refresh");
    try {
      const verified = await refreshVerification();
      if (!verified) {
        setError(
          "Your email is not verified yet. Open the verification link in your inbox and try again.",
        );
      }
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResend() {
    setError(null);
    setStatus(null);
    setBusyAction("resend");
    try {
      await resendVerification();
      setStatus("Verification email sent. Check your inbox.");
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSignOut() {
    setBusyAction("signout");
    try {
      await signOutUser();
      navigate("/auth", { replace: true });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)] px-4 py-8 text-[var(--bm-text)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 shadow-sm sm:p-8">
        <div
          className="inline-flex h-12 w-12 items-center justify-center rounded-2xl"
          style={{
            backgroundColor: "var(--bm-accent-soft)",
            color: "var(--bm-accent)",
          }}
        >
          <MailCheck size={24} />
        </div>

        <h1 className="mt-4 text-xl font-bold">Verify your email address</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--bm-text-muted)]">
          BillMates requires a verified email before loading private account data
          or shared ledgers. We sent a confirmation link to{" "}
          <strong className="text-[var(--bm-text)]">
            {firebaseUser?.email ?? "your email"}
          </strong>
          .
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
          >
            {error}
          </div>
        ) : null}

        {status ? (
          <div
            role="status"
            className="mt-4 rounded-xl border border-[var(--bm-positive)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-positive)]"
          >
            {status}
          </div>
        ) : null}

        <div className="mt-6 space-y-3">
          <button
            type="button"
            disabled={busy}
            aria-busy={busyAction === "refresh" || undefined}
            onClick={handleRefresh}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            <ActionIcon icon={RefreshCw} loading={busyAction === "refresh"} size={16} />
            <span>{busyAction === "refresh" ? "Checking…" : "I’ve verified my email"}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            aria-busy={busyAction === "resend" || undefined}
            onClick={handleResend}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--bm-text)] hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            {busyAction === "resend" ? <Spinner size={15} /> : null}
            <span>{busyAction === "resend" ? "Sending…" : "Resend verification email"}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            aria-busy={busyAction === "signout" || undefined}
            onClick={handleSignOut}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-[var(--bm-text-muted)] hover:text-[var(--bm-text)] cursor-pointer disabled:opacity-50"
          >
            <ActionIcon icon={LogOut} loading={busyAction === "signout"} size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
