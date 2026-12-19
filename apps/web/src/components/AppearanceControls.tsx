import { Monitor, Moon, Sun, Check } from "lucide-react";
import {
  THEME_LIST,
  getThemePalette,
  type Accent,
  type AppearanceMode,
} from "@billmates/themes";

export function AppearanceControls({
  accent,
  appearance,
  resolvedDark,
  onAccentChange,
  onAppearanceChange,
}: {
  accent: Accent;
  appearance: AppearanceMode;
  resolvedDark: boolean;
  onAccentChange: (next: Accent) => void;
  onAppearanceChange: (next: AppearanceMode) => void;
}) {
  const modes: ReadonlyArray<{
    id: AppearanceMode;
    label: string;
    icon: typeof Sun;
  }> = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "system", label: "System", icon: Monitor },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-[var(--bm-text)]">
          Theme accent
        </h3>
        <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
          Choose a color palette. Appearance mode stays independent.
        </p>
        <div
          className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"
          role="radiogroup"
          aria-label="Theme accent"
        >
          {THEME_LIST.map((entry) => {
            const preview = getThemePalette(entry.id, resolvedDark);
            const selected = accent === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onAccentChange(entry.id)}
                className="group flex flex-col rounded-xl border p-3 text-left transition-colors cursor-pointer"
                style={{
                  backgroundColor: preview.surface,
                  borderColor: selected ? preview.accent : preview.border,
                  boxShadow: selected
                    ? `0 0 0 1px ${preview.accent}`
                    : undefined,
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="text-sm font-semibold"
                    style={{ color: preview.text }}
                  >
                    {entry.label}
                  </span>
                  <span
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-xs"
                    style={{
                      backgroundColor: selected
                        ? preview.accent
                        : preview.surfaceSubtle,
                      color: selected ? preview.onAccent : preview.textMuted,
                    }}
                  >
                    {selected ? <Check size={12} /> : null}
                  </span>
                </div>
                <div
                  className="mt-3 flex items-center justify-between rounded-lg px-2.5 py-2"
                  style={{ backgroundColor: preview.bg }}
                >
                  <span
                    className="text-xs font-medium"
                    style={{ color: preview.textMuted }}
                  >
                    ₹300 each
                  </span>
                  <span
                    className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: preview.accent,
                      color: preview.onAccent,
                    }}
                  >
                    Save
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-[var(--bm-text)]">
          Appearance
        </h3>
        <p className="mt-1 text-sm text-[var(--bm-text-muted)]">
          Follow your system setting or lock Light or Dark mode.
        </p>
        <div
          className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-1"
          role="radiogroup"
          aria-label="Appearance mode"
        >
          {modes.map((item) => {
            const Icon = item.icon;
            const selected = appearance === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onAppearanceChange(item.id)}
                className="flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer"
                style={
                  selected
                    ? {
                        backgroundColor: "var(--bm-surface)",
                        color: "var(--bm-text)",
                        boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
                      }
                    : {
                        color: "var(--bm-text-muted)",
                      }
                }
              >
                <Icon size={16} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
