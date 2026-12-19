import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { formatFirebaseError, useAuth } from "../context/AuthContext";

export function AuthPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get("next") || "/app/home";
  const initialMode =
    searchParams.get("mode") === "register" ? "register" : "signin";

  const {
    authLoading,
    authError,
    clearAuthError,
    accountLoading,
    firebaseUser,
    emailVerified,
    account,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
  } = useAuth();

  const [mode, setMode] = useState<"signin" | "register">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(searchParams.get("mode") === "register" ? "register" : "signin");
  }, [searchParams]);

  useEffect(() => {
    if (authLoading || accountLoading) return;
    if (!firebaseUser) return;
    if (!emailVerified) {
      navigate(`/verify-email?next=${encodeURIComponent(nextPath)}`, {
        replace: true,
      });
      return;
    }
    if (!account) {
      navigate(`/onboarding?next=${encodeURIComponent(nextPath)}`, {
        replace: true,
      });
      return;
    }
    navigate(nextPath, { replace: true });
  }, [authLoading, accountLoading, firebaseUser, emailVerified, account, navigate, nextPath]);

  async function handleEmailSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      if (mode === "register") {
        await registerWithEmail(email, password);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading || firebaseUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)] text-sm text-[var(--bm-text-muted)]">
        {firebaseUser && emailVerified
          ? "Loading your ledger…"
          : "Loading BillMates…"}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col justify-center bg-[var(--bm-bg)] px-4 py-8 text-[var(--bm-text)]">
      <div className="mx-auto w-full max-w-md">
        <Link
          to="/"
          state={{ preview: true }}
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--bm-text-muted)] hover:text-[var(--bm-text)]"
        >
          <ArrowLeft size={16} />
          Back to calculator
        </Link>

        <div className="mt-4 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <img
              src="/icon-192.png"
              alt="BillMates logo"
              width="40"
              height="40"
              className="rounded-xl"
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                {mode === "register"
                  ? "Create your BillMates account"
                  : "Sign in to BillMates"}
              </h1>
              <p className="text-xs text-[var(--bm-text-muted)]">
                Verified email is required before accessing ledgers
              </p>
            </div>
          </div>

          <div
            className="mt-6 grid grid-cols-2 gap-1 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-1"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              onClick={() => {
                setMode("signin");
                setError(null);
                clearAuthError();
              }}
              className="rounded-lg px-3 py-2 text-sm font-semibold cursor-pointer"
              style={
                mode === "signin"
                  ? {
                      backgroundColor: "var(--bm-surface)",
                      color: "var(--bm-text)",
                    }
                  : { color: "var(--bm-text-muted)" }
              }
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => {
                setMode("register");
                setError(null);
                clearAuthError();
              }}
              className="rounded-lg px-3 py-2 text-sm font-semibold cursor-pointer"
              style={
                mode === "register"
                  ? {
                      backgroundColor: "var(--bm-surface)",
                      color: "var(--bm-text)",
                    }
                  : { color: "var(--bm-text-muted)" }
              }
            >
              Create account
            </button>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogle}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--bm-text)] hover:bg-[var(--bm-surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0"
              focusable="false"
            >
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-[var(--bm-text-muted)]">
            <span className="h-px flex-1 bg-[var(--bm-border)]" />
            <span>or use email</span>
            <span className="h-px flex-1 bg-[var(--bm-border)]" />
          </div>

          {error || authError ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
            >
              {error ?? authError}
            </div>
          ) : null}

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-[var(--bm-text)]"
              >
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-sm text-[var(--bm-text)]"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-[var(--bm-text)]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 pr-10 text-sm text-[var(--bm-text)]"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-2 flex items-center text-[var(--bm-text-muted)] cursor-pointer"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              {submitting ? (
                <Loader2 size={16} className="animate-spin" />
              ) : null}
              <span>
                {mode === "register" ? "Create account" : "Sign in"}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
