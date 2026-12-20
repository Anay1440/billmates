import { describe, expect, it } from "vitest";
import {
  formatMinorUnits,
  normalizeUsername,
  suggestCurrencyFromLocale,
} from "../../packages/core/src";
import {
  completeOnboardingInputSchema,
  createGroupInputSchema,
  displayNameSchema,
  usernameSchema,
} from "../../packages/schemas/src";
import {
  DEFAULT_APPEARANCE_MODE,
  DEFAULT_THEME_ACCENT,
  THEME_LIST,
  getThemeCssVariables,
  resolveDarkAppearance,
} from "../../packages/themes/src";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function linearize(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("locale currency suggestions", () => {
  it("suggests INR for an India locale", () => {
    expect(suggestCurrencyFromLocale("en-IN")).toEqual({
      currency: "INR",
      certain: true,
      region: "IN",
    });
    expect(suggestCurrencyFromLocale(["hi-IN", "en-US"])).toEqual({
      currency: "INR",
      certain: true,
      region: "IN",
    });
  });

  it("suggests EUR, USD and GBP for explicit regions", () => {
    expect(suggestCurrencyFromLocale("de-DE").currency).toBe("EUR");
    expect(suggestCurrencyFromLocale("en-US").currency).toBe("USD");
    expect(suggestCurrencyFromLocale("en-GB").currency).toBe("GBP");
  });

  it("returns uncertain when given only a language without a reliable region", () => {
    expect(suggestCurrencyFromLocale("en")).toEqual({
      currency: null,
      certain: false,
      region: null,
    });
    expect(suggestCurrencyFromLocale(["fr"])).toEqual({
      currency: null,
      certain: false,
      region: null,
    });
    expect(suggestCurrencyFromLocale("en-001")).toEqual({
      currency: null,
      certain: false,
      region: null,
    });
    expect(suggestCurrencyFromLocale(undefined)).toEqual({
      currency: null,
      certain: false,
      region: null,
    });
  });

  it("formats minor units cleanly per currency precision", () => {
    expect(formatMinorUnits(90000, "INR")).toBe("₹900");
    expect(formatMinorUnits(90050, "INR")).toContain("900.50");
    expect(formatMinorUnits(1234, "EUR")).toContain("12.34");
    expect(formatMinorUnits(500, "JPY")).toContain("500");
  });
});

describe("username and Phase 2 schemas", () => {
  it("normalizes leading @ and casing", () => {
    expect(normalizeUsername("  @Anay_K ")).toBe("anay_k");
    expect(usernameSchema.parse("  @Priya_01 ")).toBe("priya_01");
  });

  it("rejects invalid and reserved usernames", () => {
    expect(usernameSchema.safeParse("ab").success).toBe(false);
    expect(usernameSchema.safeParse("admin").success).toBe(false);
    expect(usernameSchema.safeParse("billmates").success).toBe(false);
    expect(usernameSchema.safeParse("bad!name").success).toBe(false);
  });

  it("rejects reserved display names without blocking normal names", () => {
    for (const reserved of ["You", "me", "  MYSELF  ", "Guest", "Admin", "Deleted", "BillMates", "Unknown"]) {
      expect(displayNameSchema.safeParse(reserved).success).toBe(false);
    }
    for (const allowed of ["Anay", "Meera Patel", "Allison", "Mayur", "Younis Khan"]) {
      expect(displayNameSchema.safeParse(allowed).success).toBe(true);
    }
  });

  it("validates onboarding and group creation inputs", () => {
    const onboarding = completeOnboardingInputSchema.parse({
      displayName: "Anay",
      username: "@anay_k",
      defaultCurrency: "EUR",
    });
    expect(onboarding.themeAccent).toBe("Graphite");
    expect(onboarding.appearanceMode).toBe("system");

    const group = createGroupInputSchema.parse({
      name: "Goa trip",
      members: [{ kind: "guest", displayName: "Dev" }],
    });
    expect(group.simplifyDebts).toBe(true);
    expect(group.members).toHaveLength(1);
  });
});

describe("theme registry, appearance modes and WCAG contrast", () => {
  it("defaults to Graphite and System", () => {
    expect(DEFAULT_THEME_ACCENT).toBe("Graphite");
    expect(DEFAULT_APPEARANCE_MODE).toBe("system");
  });

  it("resolves Light, Dark and System appearance independently", () => {
    expect(resolveDarkAppearance("light", true)).toBe(false);
    expect(resolveDarkAppearance("dark", false)).toBe(true);
    expect(resolveDarkAppearance("system", true)).toBe(true);
    expect(resolveDarkAppearance("system", false)).toBe(false);
  });

  it.each(THEME_LIST.map((theme) => [theme.id, theme] as const))(
    "meets WCAG contrast requirements for %s in light and dark modes",
    (_id, theme) => {
      for (const palette of [theme.light, theme.dark]) {
        for (const color of [palette.positive, palette.negative]) {
          expect(contrastRatio(color, palette.surface)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(color, palette.surfaceSubtle)).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(palette.text, palette.bg)).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(
          contrastRatio(palette.text, palette.surface),
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(palette.textMuted, palette.surface),
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(palette.onAccent, palette.accent),
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(palette.accent, palette.surface),
        ).toBeGreaterThanOrEqual(3.0);
      }

      const vars = getThemeCssVariables(theme.id, true);
      expect(vars["--bm-accent"]).toBe(theme.dark.accent);
    },
  );
});
