import { expect, test } from "@playwright/test";
import { registerAndOnboard } from "./common/verification";
import { releaseServer } from "../../apps/web/test/releaseServer";
import {
  THEME_REGISTRY,
  getThemeCssVariables,
} from "../../packages/themes/src";

test("a waiting release updates once, preserving offline drafts and other tabs", async ({
  browser,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Only build the second release once",
  );
  test.setTimeout(120_000);
  const server = await releaseServer();
  const context = await browser.newContext({ baseURL: server.baseURL });
  context.setDefaultTimeout(12000);
  try {
    const page = await context.newPage();
    const user = "update" + Date.now().toString(36);
    await registerAndOnboard(page, user + "@example.com", "Update Test", user);
    await page.goto("/app/settings?section=device");
    await expect(
      page.getByText(/BillMates v\d+\.\d+\.\d+ \(Build/),
    ).toBeVisible();
    const check = page.getByRole("button", { name: "Check for updates" });
    await check.click();
    await expect(page.getByText("You’re up to date.")).toBeVisible();
    const other = await context.newPage();
    await other.goto("/app/home");
    const add = other
      .getByRole("complementary")
      .getByRole("button", { name: "Add expense" });
    await add.click();
    await other.getByLabel("Description").fill("Still editing");
    await server.deploy();
    await check.click();
    await expect(
      page.getByRole("button", { name: "Update now" }),
    ).toBeVisible();
    await page.goto("/app/home");
    const banner = page.getByRole("complementary", { name: "App update" });
    await page.setViewportSize({ width: 320, height: 720 });
    const update = banner.getByRole("button", { name: "Update now" });
    await expect(update).toBeVisible();
    for (const { id } of Object.values(THEME_REGISTRY)) {
      for (const dark of [false, true]) {
        const fits = await update.evaluate(
          (button, variables) => {
            const card = button.closest("aside")!;
            for (const [key, value] of Object.entries(variables))
              card.style.setProperty(key, value);
            const style = getComputedStyle(button);
            return (
              card.scrollWidth <= card.clientWidth &&
              style.color !== style.backgroundColor
            );
          },
          getThemeCssVariables(id, dark),
        );
        expect(fits, `${id} dark=${dark}`).toBe(true);
      }
    }
    await update.focus();
    await page.keyboard.press("Tab");
    await expect(banner.getByRole("button", { name: "Later" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload();
    await expect(page.getByRole("heading", { name: /Hi,/ })).toBeVisible();
    await expect(banner).toBeHidden();
    await context.setOffline(true);
    await page
      .getByRole("complementary", { name: "Desktop sidebar" })
      .getByRole("button", { name: "Add expense" })
      .click();
    await page.getByLabel("Description").fill("Queued during update");
    await page.getByLabel("Amount").fill("300");
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(page.getByText("Queued during update")).toBeVisible();
    await page.goto("/app/settings?section=device");
    // React Router history changes can also emit framenavigated. Count documents.
    await page.addInitScript(() => {
      if (window === window.top) {
        sessionStorage.setItem(
          "documents",
          String(Number(sessionStorage.getItem("documents")) + 1),
        );
      }
    });
    await page.getByRole("button", { name: "Update now" }).press("Enter");
    await expect(
      page.getByText("BillMates v1.0.1 (Build 987654)"),
    ).toBeVisible();
    await expect(other.getByLabel("Description")).toHaveValue("Still editing");
    expect(await page.evaluate(() => sessionStorage.getItem("documents"))).toBe(
      "1",
    );
    await page.goto("/app/home");
    await expect(page.getByText("Queued during update")).toBeVisible();
    await expect(banner).toBeHidden();
  } finally {
    await context.close();
    await server.close();
  }
});
