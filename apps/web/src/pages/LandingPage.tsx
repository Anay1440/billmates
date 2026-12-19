import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import {
  Bot,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sun,
  UsersRound,
} from "lucide-react";
import { splitEqually } from "@billmates/core";
import { previewAmount } from "@billmates/schemas";
import {
  hasSessionHint,
  isStandaloneDisplayMode,
} from "../common/sessionHint";
import { useTheme } from "../context/ThemeContext";
import { AssistantSetup } from "../components/AssistantSetup";
import { InstallGuide } from "../components/InstallGuide";

const formatInr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

export function LandingPage() {
  const location = useLocation();
  const { resolvedDark, toggleDark } = useTheme();

  const [amount, setAmount] = useState("900");
  const [count, setCount] = useState(3);

  const allowLanding = Boolean(
    (location.state as { preview?: boolean } | null)?.preview,
  );
  if (hasSessionHint() || (isStandaloneDisplayMode() && !allowLanding)) {
    return <Navigate to="/app/home" replace />;
  }

  const parsed = previewAmount.safeParse(
    /^\d+(\.\d{0,2})?$/.test(amount) ? Math.round(Number(amount) * 100) : NaN,
  );
  const shares = parsed.success ? splitEqually(parsed.data, count) : [];
  const first = shares[0];
  const last = shares.at(-1);
  const uneven = first !== last;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bm-bg)] text-[var(--bm-text)]">
      <header className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-[var(--bm-text)]"
        >
          <img
            width="44"
            height="44"
            src="/icon-192.png"
            alt="BillMates logo"
            className="rounded-xl"
          />
          <span>BillMates</span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            aria-label="Toggle dark mode"
            aria-pressed={resolvedDark}
            onClick={toggleDark}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)] hover:opacity-90 cursor-pointer"
          >
            {resolvedDark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          <Link
            to="/auth"
            className="rounded-full border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-2 text-sm font-semibold text-[var(--bm-text)] hover:bg-[var(--bm-surface-subtle)]"
          >
            Sign in
          </Link>
          <Link
            to="/auth?mode=register"
            className="hidden sm:inline-flex rounded-full px-4 py-2 text-sm font-semibold"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            Create account
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1080px] flex-1 px-4 py-6 sm:px-6 sm:py-10">
        <div className="grid items-center gap-8 md:grid-cols-[1.2fr_1fr] md:gap-12">
          <section>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bm-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--bm-accent)]">
              Free & open source · MIT License
            </span>
            <h1 className="mt-4 text-4xl font-extrabold tracking-tight leading-[1.05] sm:text-6xl">
              Split the bill.
              <br />
              <span className="text-[var(--bm-accent)]">Keep it simple.</span>
            </h1>
            <p className="mt-4 max-w-[42ch] text-base leading-relaxed text-[var(--bm-text-muted)] sm:text-lg">
              Out for lunch or away for the weekend? Record shared expenses, see
              who owes whom, and settle up on your phone or through a connected
              AI assistant.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to="/auth?mode=register"
                className="inline-flex items-center justify-center rounded-xl px-5 py-3 text-sm font-semibold"
                style={{
                  backgroundColor: "var(--bm-accent)",
                  color: "var(--bm-on-accent)",
                }}
              >
                Get started free
              </Link>
              <Link
                to="/auth"
                className="inline-flex items-center justify-center rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-5 py-3 text-sm font-semibold text-[var(--bm-text)] hover:bg-[var(--bm-surface-subtle)]"
              >
                Sign in to your ledger
              </Link>
            </div>
          </section>

          <section className="bm-slip p-6 sm:p-8" aria-label="Split calculator">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold tracking-tight">Quick split</h2>
              <button
                type="button"
                aria-label="Reset split"
                onClick={() => {
                  setAmount("900");
                  setCount(3);
                }}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)] hover:opacity-90 cursor-pointer"
              >
                <RotateCcw size={19} />
              </button>
            </div>
            <label
              htmlFor="amount"
              className="mt-5 block text-sm font-medium text-[var(--bm-text-muted)]"
            >
              Bill total
            </label>
            <div className="mt-1 flex items-center gap-2 text-3xl font-bold tracking-tight sm:text-4xl">
              <span>₹</span>
              <input
                id="amount"
                type="search"
                aria-invalid={!parsed.success}
                aria-describedby="split-result"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                maxLength={9}
                onFocus={(event) => event.target.select()}
                onChange={(event) => setAmount(event.target.value)}
                className="w-full min-w-0 bg-transparent text-[var(--bm-text)]"
              />
            </div>
            <div className="my-5 flex items-center justify-between border-y border-dashed border-[var(--bm-border)] py-4 font-medium">
              <div className="flex items-center gap-2">
                <UsersRound size={20} aria-hidden="true" />
                <span>People</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Remove person"
                  disabled={count <= 2}
                  onClick={() => setCount(count - 1)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)] disabled:opacity-40 cursor-pointer"
                >
                  <Minus size={18} />
                </button>
                <strong className="w-6 text-center">{count}</strong>
                <button
                  type="button"
                  aria-label="Add person"
                  disabled={count >= 99}
                  onClick={() => setCount(count + 1)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bm-accent-soft)] text-[var(--bm-accent)] disabled:opacity-40 cursor-pointer"
                >
                  <Plus size={18} />
                </button>
              </div>
            </div>
            <output
              id="split-result"
              aria-live="polite"
              className="block min-h-[45px] text-[var(--bm-accent)]"
            >
              {first === undefined || last === undefined ? (
                "Enter ₹0.01 to ₹999,999.99 with up to two decimal places."
              ) : uneven ? (
                <>
                  {[first, last].map((value) => (
                    <div
                      className="flex flex-wrap items-center justify-between gap-1 text-2xl font-bold tracking-tight"
                      key={value}
                    >
                      <span className="text-base font-medium">
                        {shares.filter((n) => n === value).length} ×
                      </span>{" "}
                      {formatInr.format(value / 100)}
                    </div>
                  ))}
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-1 text-2xl font-bold tracking-tight">
                  <span className="text-base font-medium">Per person</span>
                  {formatInr.format(first / 100)}
                </div>
              )}
            </output>
          </section>
        </div>

        <section
          aria-label="Why BillMates"
          className="mt-14 grid gap-4 sm:grid-cols-3"
        >
          <InstallGuide />
          <article className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5">
            <Bot
              size={20}
              className="text-[var(--bm-accent)]"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-base font-bold">
              Connect an AI assistant
            </h2>
            <AssistantSetup />
          </article>
          <article className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5">
            <ShieldCheck
              size={20}
              className="text-[var(--bm-accent)]"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-base font-bold">
              Free & open source (MIT)
            </h2>
            <p className="mt-1.5 text-sm text-[var(--bm-text-muted)]">
              Use the hosted app or run your own copy on Firebase. The code is
              free under the MIT license. Hosting costs depend on usage.
            </p>
            <a
              className="mt-3 inline-block py-2 text-sm font-bold text-[var(--bm-accent)] underline underline-offset-4"
              href="https://github.com/Anay1440/billmates/blob/main/docs/deployment.md"
            >
              Self-hosting guide
            </a>
          </article>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-[1080px] px-4 py-6 text-sm text-[var(--bm-text-muted)] sm:px-6">
        Preview calculator · Calculations stay on this device · MIT License
      </footer>
    </div>
  );
}
