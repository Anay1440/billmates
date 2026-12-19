import { expect, test } from "@playwright/test";

test("installation help and assistant setup work by keyboard without clipboard access", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    Object.defineProperty(document, "execCommand", {
      value: () => false,
      configurable: true,
    });
  });
  await page.goto("/?invite=private#fragment");
  await page.getByText("Installation steps").press("Enter");
  for (const platform of ["Android", "iPhone or iPad", "Desktop"]) {
    await expect(page.getByText(platform, { exact: true })).toBeVisible();
  }
  const url = page.getByLabel("Server URL", { exact: true });
  await expect(url).toHaveValue(new URL("/mcp", page.url()).href);
  await page.getByRole("button", { name: "Copy server URL" }).press("Enter");
  await expect(page.getByText(/copy it manually/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Self-hosting guide" }),
  ).toBeVisible();
});

test("every palette keeps keyboard focus visible and the split readable", async ({
  page,
}) => {
  await page.goto("/");
  for (const accent of ["Graphite", "Teal", "Indigo"]) {
    for (const mode of ["light", "dark"]) {
      await page.evaluate(
        ([accent, mode]) => {
          localStorage.setItem("billmates.themeAccent", accent!);
          localStorage.setItem("billmates.appearanceMode", mode!);
        },
        [accent, mode],
      );
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-accent", accent);
      await expect(page.locator("html")).toHaveAttribute(
        "data-dark",
        String(mode === "dark"),
      );
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
        "content",
        "transparent",
      );
      await page.getByLabel("Reset split").focus();
      await page.keyboard.press("Tab");
      const amount = page.getByLabel("Bill total");
      await expect(amount).toBeFocused();
      await expect(amount).toHaveCSS("outline-style", "solid");
      await amount.fill("-1");
      await expect(amount).toHaveAttribute("aria-invalid", "true");
      await amount.fill("900");
      await expect(page.locator("output")).toContainText("₹300.00");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  }
});

test("copies the public endpoint and handles the optional installation prompt", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          document.documentElement.dataset.copied = value;
        },
      },
    });
  });
  await page.goto("/?invite=private");
  await page.getByRole("button", { name: "Copy server URL" }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-copied",
    new URL("/mcp", page.url()).href,
  );
  await expect(
    page.getByRole("button", { name: "Server URL copied" }),
  ).toBeVisible();

  await page.evaluate(() => {
    const event = Object.assign(
      new Event("beforeinstallprompt", { cancelable: true }),
      {
        prompt: async () => {
          document.documentElement.dataset.prompted = "true";
        },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      },
    );
    window.dispatchEvent(event);
  });
  await page.getByRole("button", { name: "Install BillMates" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-prompted", "true");
  await expect(page.getByText("Installed on this device")).toBeVisible();
});

test("manifest opens the app route without overriding Android navigation color", async ({
  request,
}) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as Record<string, string>;
  expect(manifest.start_url).toBe("/app/home");
  expect(manifest).not.toHaveProperty("theme_color");
  expect(manifest.background_color).toBe("#f4f4f5");
});

test("standalone launches bypass the landing page and allow returning to the calculator", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      if (query === "(display-mode: standalone)") {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        } as MediaQueryList;
      }
      return originalMatchMedia(query);
    };
  });

  await page.goto("/");
  await expect(page).toHaveURL(/\/auth\?next=%2Fapp%2Fhome$/);
  await expect(
    page.getByRole("heading", { name: "Sign in to BillMates" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Back to calculator" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Quick split")).toBeVisible();
});

test("stale session hint redirects once and clears when unauthenticated", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("billmates.hasSession", "1");
    }
  });

  await page.goto("/");
  await expect(page).toHaveURL(/\/auth\?next=%2Fapp%2Fhome$/);
  await expect(
    page.getByRole("heading", { name: "Sign in to BillMates" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("billmates.hasSession")),
  ).toBeNull();

  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Quick split")).toBeVisible();
});
