import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_APPEARANCE_MODE,
  DEFAULT_THEME_ACCENT,
  getThemeCssVariables,
  isAccent,
  isAppearanceMode,
  resolveDarkAppearance,
  type Accent,
  type AppearanceMode,
} from "@billmates/themes";

const ACCENT_STORAGE_KEY = "billmates.themeAccent";
const APPEARANCE_STORAGE_KEY = "billmates.appearanceMode";

interface ThemeContextValue {
  accent: Accent;
  appearance: AppearanceMode;
  resolvedDark: boolean;
  setAccent: (next: Accent) => void;
  setAppearance: (next: AppearanceMode) => void;
  toggleDark: () => void;
  syncPreferences: (nextAccent: Accent, nextAppearance: AppearanceMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredAccent(): Accent {
  try {
    const value = localStorage.getItem(ACCENT_STORAGE_KEY);
    return isAccent(value) ? value : DEFAULT_THEME_ACCENT;
  } catch {
    return DEFAULT_THEME_ACCENT;
  }
}

function readStoredAppearance(): AppearanceMode {
  try {
    const value = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    return isAppearanceMode(value) ? value : DEFAULT_APPEARANCE_MODE;
  } catch {
    return DEFAULT_APPEARANCE_MODE;
  }
}

function readSystemDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [accent, setAccentState] = useState<Accent>(readStoredAccent);
  const [appearance, setAppearanceState] =
    useState<AppearanceMode>(readStoredAppearance);
  const [systemDark, setSystemDark] = useState<boolean>(readSystemDark);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (event: MediaQueryListEvent) => {
      setSystemDark(event.matches);
    };
    media.addEventListener("change", listener);
    // The system theme can change between the initial render and subscription.
    setSystemDark(media.matches);
    return () => media.removeEventListener("change", listener);
  }, []);

  const resolvedDark = resolveDarkAppearance(appearance, systemDark);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = accent;
    root.dataset.dark = String(resolvedDark);
    root.style.colorScheme = resolvedDark ? "dark" : "light";
    const vars = getThemeCssVariables(accent, resolvedDark);
    for (const [key, value] of Object.entries(vars)) {
      root.style.setProperty(key, value);
    }
  }, [accent, resolvedDark]);

  const setAccent = useCallback((next: Accent) => {
    setAccentState(next);
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota / privacy errors.
    }
  }, []);

  const setAppearance = useCallback((next: AppearanceMode) => {
    setAppearanceState(next);
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota / privacy errors.
    }
  }, []);

  const toggleDark = useCallback(() => {
    setAppearanceState((prev) => {
      const currentDark = resolveDarkAppearance(prev, readSystemDark());
      const next: AppearanceMode = currentDark ? "light" : "dark";
      try {
        localStorage.setItem(APPEARANCE_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  const syncPreferences = useCallback(
    (nextAccent: Accent, nextAppearance: AppearanceMode) => {
      setAccent(nextAccent);
      setAppearance(nextAppearance);
    },
    [setAccent, setAppearance],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      accent,
      appearance,
      resolvedDark,
      setAccent,
      setAppearance,
      toggleDark,
      syncPreferences,
    }),
    [
      accent,
      appearance,
      resolvedDark,
      setAccent,
      setAppearance,
      toggleDark,
      syncPreferences,
    ],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
