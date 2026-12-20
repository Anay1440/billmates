import { Spinner } from "../common/ActionButton";
import { BillMatesLogo } from "../common/BillMatesLogo";
import { Select, SelectItem } from "../common/Controls";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  SUPPORTED_CURRENCIES,
  suggestCurrencyFromLocale,
  type CurrencyCode,
} from "@billmates/core";
import {
  completeOnboardingInputSchema,
  isReservedDisplayName,
} from "@billmates/schemas";
import { AppearanceControls } from "../components/AppearanceControls";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

export function OnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get("next") || "/app/home";

  const {
    authLoading,
    accountLoading,
    firebaseUser,
    emailVerified,
    account,
    completeOnboarding,
    signOutUser,
  } = useAuth();
  const { accent, appearance, resolvedDark, setAccent, setAppearance } =
    useTheme();

  const suggestion = useMemo(() => {
    const locales =
      typeof navigator !== "undefined"
        ? navigator.languages?.length
          ? navigator.languages
          : [navigator.language]
        : [];
    return suggestCurrencyFromLocale(locales);
  }, []);

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode | "">(
    () =>
      suggestion.certain && suggestion.currency ? suggestion.currency : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (firebaseUser?.displayName && !displayName) {
      setDisplayName(firebaseUser.displayName);
    }
  }, [firebaseUser, displayName]);

  useEffect(() => {
    if (authLoading || accountLoading) return;
    if (!firebaseUser) {
      navigate(`/auth?next=${encodeURIComponent(nextPath)}`, {
        replace: true,
      });
      return;
    }
    if (!emailVerified) {
      navigate(`/verify-email?next=${encodeURIComponent(nextPath)}`, {
        replace: true,
      });
      return;
    }
    if (account?.onboardingCompleted) {
      navigate(nextPath, { replace: true });
    }
  }, [
    authLoading,
    accountLoading,
    firebaseUser,
    emailVerified,
    account,
    navigate,
    nextPath,
  ]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!defaultCurrency) {
      setError("Please select your default currency.");
      return;
    }

    const parsed = completeOnboardingInputSchema.safeParse({
      displayName,
      username,
      defaultCurrency,
      themeAccent: accent,
      appearanceMode: appearance,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Check your profile details.",
      );
      return;
    }

    setSubmitting(true);
    try {
      await completeOnboarding(parsed.data);
      navigate(nextPath, { replace: true });
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bm-bg)] px-4 py-8 text-[var(--bm-text)]">
      <div className="mx-auto w-full max-w-xl rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BillMatesLogo size={40} />
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                Set up your profile
              </h1>
              <p className="text-xs text-[var(--bm-text-muted)]">
                Choose how friends recognize you and your default ledger
                currency
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="text-xs font-medium text-[var(--bm-text-muted)] hover:text-[var(--bm-text)] cursor-pointer"
          >
            Sign out
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="onboarding-display-name"
              className="block text-sm font-medium text-[var(--bm-text)]"
            >
              Display name
            </label>
            <input
              autoComplete="off"
              id="onboarding-display-name"
              type="search"
              required
              maxLength={60}
              value={displayName}
              aria-invalid={isReservedDisplayName(displayName) || undefined}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Your name"
              className="mt-1.5 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-sm text-[var(--bm-text)]"
            />
            {isReservedDisplayName(displayName) ? (
              <p className="mt-1 text-xs text-[var(--bm-negative)]">
                That display name is reserved. Please use a different name.
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="onboarding-username"
              className="block text-sm font-medium text-[var(--bm-text)]"
            >
              Unique username
            </label>
            <div className="bm-input-shell mt-1.5 flex items-center rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5">
              <span className="text-sm font-semibold text-[var(--bm-text-muted)]">
                @
              </span>
              <input
                autoComplete="off"
                id="onboarding-username"
                type="search"
                required
                maxLength={24}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="your_username"
                className="w-full bg-transparent py-2.5 pl-1 text-sm text-[var(--bm-text)] focus:outline-none"
              />
            </div>
            <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
              3–24 lowercase letters, numbers, underscores or hyphens. Only your
              display name, username and avatar are shown in discovery.
            </p>
          </div>

          <div>
            <label
              htmlFor="onboarding-currency"
              className="block text-sm font-medium text-[var(--bm-text)]"
            >
              Default currency
            </label>
            <Select
              id="onboarding-currency"
              placeholder="Select your currency"
              required
              value={defaultCurrency}
              onValueChange={(next) =>
                setDefaultCurrency(next as CurrencyCode | "")
              }
              className="mt-1.5 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-sm text-[var(--bm-text)]"
            >
              {SUPPORTED_CURRENCIES.map((currency) => (
                <SelectItem key={currency.code} value={currency.code}>
                  {currency.code} — {currency.name} ({currency.symbol})
                </SelectItem>
              ))}
            </Select>
            {suggestion.certain && suggestion.currency ? (
              <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
                Suggested {suggestion.currency} from your device region (
                {suggestion.region}). You can change it anytime.
              </p>
            ) : (
              <p
                role="status"
                className="mt-1 text-xs font-medium text-[var(--bm-accent)]"
              >
                Your browser language has no specific currency region. Choose
                your default currency above.
              </p>
            )}
          </div>

          <div className="border-t border-[var(--bm-border)] pt-5">
            <AppearanceControls
              accent={accent}
              appearance={appearance}
              resolvedDark={resolvedDark}
              onAccentChange={setAccent}
              onAppearanceChange={setAppearance}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            aria-busy={submitting || undefined}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            {submitting ? <Spinner size={15} /> : null}
            <span>{submitting ? "Saving profile…" : "Finish setup"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
