import { test, expect } from "@playwright/test";

test.describe("Phase 2 landing, themes, auth UI and guards", () => {
  test("displays branding, MCP/MIT intro and persists appearance across reloads", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.getByRole("img", { name: "BillMates logo" }),
    ).toBeVisible();
    await expect(page.getByText("MIT License").first()).toBeVisible();
    await expect(page.getByText("Model Context Protocol (MCP)")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Sign in", exact: true }),
    ).toBeVisible();

    const html = page.locator("html");
    const initialDark = await html.getAttribute("data-dark");
    await page.getByLabel("Toggle dark mode").click();
    const toggledDark = await html.getAttribute("data-dark");
    expect(toggledDark).not.toBe(initialDark);

    // Stored appearance preference is restored before first paint on reload.
    await page.reload();
    expect(await html.getAttribute("data-dark")).toBe(toggledDark);

    // System appearance follows OS media changes while explicit mode ignores them.
    await page.evaluate(() => {
      localStorage.setItem("billmates.appearanceMode", "system");
    });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    expect(await html.getAttribute("data-dark")).toBe("true");

    await expect(page.getByLabel("Toggle dark mode")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.emulateMedia({ colorScheme: "light" });
    await expect(html).toHaveAttribute("data-dark", "false");

    expect(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    ).toBe(true);
  });

  test("navigates to auth page with touch or keyboard and preserves accessible layout", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/auth$/);

    await expect(
      page.getByRole("heading", { name: "Sign in to BillMates" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toBeVisible();

    const createTab = page.getByRole("tab", { name: "Create account" });
    if (test.info().project.use.hasTouch) {
      await createTab.tap();
    } else {
      await createTab.focus();
      await createTab.press("Enter");
    }
    await expect(
      page.getByRole("heading", { name: "Create your BillMates account" }),
    ).toBeVisible();

    const emailInput = page.getByLabel("Email address");
    const passwordInput = page.getByLabel("Password", { exact: true });
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();

    // Prevent iOS Safari / PWA auto-zoom on focus by keeping text inputs >= 16px on touch devices.
    const emailFontSize = await emailInput.evaluate((el) =>
      parseFloat(getComputedStyle(el).fontSize),
    );
    const passwordFontSize = await passwordInput.evaluate((el) =>
      parseFloat(getComputedStyle(el).fontSize),
    );
    if (test.info().project.use.hasTouch) {
      expect(emailFontSize).toBeGreaterThanOrEqual(16);
      expect(passwordFontSize).toBeGreaterThanOrEqual(16);
    } else {
      expect(emailFontSize).toBe(14);
      expect(passwordFontSize).toBe(14);
    }

    expect(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    ).toBe(true);
  });

  test("redirects unauthenticated visitors away from protected routes", async ({
    page,
  }) => {
    await page.goto("/app/home");
    await expect(page).toHaveURL(/\/auth\?next=/);
  });
});
