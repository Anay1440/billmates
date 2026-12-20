import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@billmates/core";
import { isReservedDisplayName } from "@billmates/schemas";
import { Spinner } from "../common/ActionButton";
import { PictureEditor } from "../components/PictureEditor";
import { Select, SelectItem } from "../common/Controls";
import type { SettingsPageModel } from "./useSettingsPageModel";

export function ProfileSettings({ model }: { model: SettingsPageModel }) {
  const {
    account,
    displayName,
    setDisplayName,
    username,
    setUsername,
    defaultCurrency,
    setDefaultCurrency,
    profileStatus,
    profileError,
    savingProfile,
    handleProfileSubmit,
  } = model;
  return (
    <>
      <section
        aria-labelledby="settings-profile-heading"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
      >
        <h1 id="settings-profile-heading" className="text-base font-bold">
          Profile & default currency
        </h1>

        <PictureEditor name={account.displayName} avatarUrl={account.avatarUrl} />
        {profileError ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
          >
            {profileError}
          </div>
        ) : null}

        {profileStatus ? (
          <div
            role="status"
            className="mt-4 rounded-xl border border-[var(--bm-positive)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-positive)]"
          >
            {profileStatus}
          </div>
        ) : null}

        <form onSubmit={handleProfileSubmit} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-display-name" className="block text-sm font-medium">
                Display name
              </label>
              <input
                autoComplete="off"
                id="settings-display-name"
                type="search"
                required
                maxLength={60}
                value={displayName}
                aria-invalid={isReservedDisplayName(displayName) || undefined}
                onChange={(event) => setDisplayName(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-sm"
              />
              {isReservedDisplayName(displayName) ? (
                <p className="mt-1 text-xs text-[var(--bm-negative)]">
                  That display name is reserved. Please use a different name.
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="settings-username" className="block text-sm font-medium">
                Username
              </label>
              <div className="bm-input-shell mt-1.5 flex items-center rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5">
                <span className="text-sm font-semibold text-[var(--bm-text-muted)]">@</span>
                <input
                  autoComplete="off"
                  id="settings-username"
                  type="search"
                  required
                  maxLength={24}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  className="w-full bg-transparent py-2.5 pl-1 text-sm focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="settings-currency" className="block text-sm font-medium">
              Default currency
            </label>
            <Select
              id="settings-currency"
              value={defaultCurrency}
              onValueChange={(next) => setDefaultCurrency(next as CurrencyCode)}
              className="mt-1.5 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-sm"
            >
              {SUPPORTED_CURRENCIES.map((currency) => (
                <SelectItem key={currency.code} value={currency.code}>
                  {currency.code} — {currency.name} ({currency.symbol})
                </SelectItem>
              ))}
            </Select>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            aria-busy={savingProfile || undefined}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            {savingProfile ? <Spinner size={14} /> : null}
            <span>{savingProfile ? "Saving…" : "Save profile"}</span>
          </button>
        </form>
      </section>
    </>
  );
}
