import { Link, Navigate, useLocation } from "react-router";
import {
  Bot,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { BillMatesLogo } from "../common/BillMatesLogo";
import {
  hasSessionHint,
  isStandaloneDisplayMode,
} from "../common/sessionHint";
import { useTheme } from "../context/ThemeContext";
import { AssistantSetup } from "../components/AssistantSetup";
import { InstallGuide } from "../components/InstallGuide";

export function LandingPage() {
  const location = useLocation();
  const { resolvedDark, toggleDark } = useTheme();

  const allowLanding = Boolean(
    (location.state as { preview?: boolean } | null)?.preview,
  );
  if (hasSessionHint() || (isStandaloneDisplayMode() && !allowLanding)) {
    return <Navigate to="/app/home" replace />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bm-bg)] text-[var(--bm-text)]">
      <header className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-[var(--bm-text)]"
        >
          <BillMatesLogo size={44} />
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
                Get started
              </Link>
            </div>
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
    </div>
  );
}
