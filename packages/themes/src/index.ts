export const accents = {
  Graphite: ["#262627", "#ececef"],
  Teal: ["#00685d", "#73e3cc"],
  Indigo: ["#5035bd", "#bcb0ff"],
} as const;

export type Accent = keyof typeof accents;
export type AppearanceMode = "light" | "dark" | "system";

export interface ThemePalette {
  readonly bg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly surfaceSubtle: string;
  readonly text: string;
  readonly textMuted: string;
  readonly border: string;
  readonly accent: string;
  readonly accentHover: string;
  readonly accentSoft: string;
  readonly onAccent: string;
  readonly focus: string;
  readonly positive: string;
  readonly negative: string;
}

export interface ThemeEntry {
  readonly id: Accent;
  readonly label: string;
  readonly description: string;
  readonly light: ThemePalette;
  readonly dark: ThemePalette;
}

export const THEME_REGISTRY: Record<Accent, ThemeEntry> = {
  Graphite: {
    id: "Graphite",
    label: "Graphite",
    description: "Crisp neutral slate with high-contrast monochrome ink",
    light: {
      bg: "#f4f4f5",
      surface: "#ffffff",
      surfaceElevated: "#ffffff",
      surfaceSubtle: "#e9e9ec",
      text: "#18181b",
      textMuted: "#52525b",
      border: "#d4d4d8",
      accent: "#262627",
      accentHover: "#141415",
      accentSoft: "#e4e4e7",
      onAccent: "#ffffff",
      focus: "#262627",
      positive: "#166534",
      negative: "#b91c1c",
    },
    dark: {
      bg: "#121214",
      surface: "#1c1c1f",
      surfaceElevated: "#252529",
      surfaceSubtle: "#2c2c31",
      text: "#f4f4f5",
      textMuted: "#a1a1aa",
      border: "#38383f",
      accent: "#ececef",
      accentHover: "#ffffff",
      accentSoft: "#2e2e33",
      onAccent: "#141416",
      focus: "#ececef",
      positive: "#4ade80",
      negative: "#f87171",
    },
  },
  Teal: {
    id: "Teal",
    label: "Teal",
    description: "Fresh mint paper with deep evergreen teal",
    light: {
      bg: "#eff6f2",
      surface: "#ffffff",
      surfaceElevated: "#ffffff",
      surfaceSubtle: "#e3eee8",
      text: "#13211c",
      textMuted: "#475952",
      border: "#cddad4",
      accent: "#00685d",
      accentHover: "#005249",
      accentSoft: "#d9ede7",
      onAccent: "#ffffff",
      focus: "#00685d",
      positive: "#166534",
      negative: "#b91c1c",
    },
    dark: {
      bg: "#121816",
      surface: "#1c2421",
      surfaceElevated: "#232d29",
      surfaceSubtle: "#2a3632",
      text: "#edf5f1",
      textMuted: "#a6bab2",
      border: "#384742",
      accent: "#73e3cc",
      accentHover: "#94ebd9",
      accentSoft: "#1d3a34",
      onAccent: "#0c221d",
      focus: "#73e3cc",
      positive: "#4ade80",
      negative: "#fca5a5",
    },
  },
  Indigo: {
    id: "Indigo",
    label: "Indigo",
    description: "Cool stone surfaces paired with vivid violet-indigo",
    light: {
      bg: "#f3f2fa",
      surface: "#ffffff",
      surfaceElevated: "#ffffff",
      surfaceSubtle: "#e8e5f5",
      text: "#18152b",
      textMuted: "#514d6b",
      border: "#d5d0e8",
      accent: "#5035bd",
      accentHover: "#40289e",
      accentSoft: "#e5dff8",
      onAccent: "#ffffff",
      focus: "#5035bd",
      positive: "#166534",
      negative: "#b91c1c",
    },
    dark: {
      bg: "#14121f",
      surface: "#1e1b2d",
      surfaceElevated: "#262238",
      surfaceSubtle: "#2f2a45",
      text: "#f3f1fc",
      textMuted: "#b4afd0",
      border: "#3d3759",
      accent: "#bcb0ff",
      accentHover: "#cfc6ff",
      accentSoft: "#2d2552",
      onAccent: "#181233",
      focus: "#bcb0ff",
      positive: "#4ade80",
      negative: "#f87171",
    },
  },
};

export const THEME_LIST: readonly ThemeEntry[] = Object.values(THEME_REGISTRY);

export const DEFAULT_THEME_ACCENT: Accent = "Graphite";
export const DEFAULT_APPEARANCE_MODE: AppearanceMode = "system";

export function isAccent(value: unknown): value is Accent {
  return typeof value === "string" && value in THEME_REGISTRY;
}

export function isAppearanceMode(value: unknown): value is AppearanceMode {
  return value === "light" || value === "dark" || value === "system";
}

export function resolveDarkAppearance(
  mode: AppearanceMode,
  systemPrefersDark: boolean,
): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return systemPrefersDark;
}

export function getThemePalette(accent: Accent, dark: boolean): ThemePalette {
  const entry = THEME_REGISTRY[accent] ?? THEME_REGISTRY[DEFAULT_THEME_ACCENT];
  return dark ? entry.dark : entry.light;
}

export function getThemeCssVariables(
  accent: Accent,
  dark: boolean,
): Record<string, string> {
  const p = getThemePalette(accent, dark);
  return {
    "--bm-bg": p.bg,
    "--bm-surface": p.surface,
    "--bm-surface-elevated": p.surfaceElevated,
    "--bm-surface-subtle": p.surfaceSubtle,
    "--bm-text": p.text,
    "--bm-text-muted": p.textMuted,
    "--bm-border": p.border,
    "--bm-accent": p.accent,
    "--bm-accent-hover": p.accentHover,
    "--bm-accent-soft": p.accentSoft,
    "--bm-on-accent": p.onAccent,
    "--bm-focus": p.focus,
    "--bm-positive": p.positive,
    "--bm-negative": p.negative,
  };
}
