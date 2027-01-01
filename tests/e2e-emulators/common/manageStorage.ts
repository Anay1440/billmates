import { THEME_LIST, getThemeCssVariables } from "../../../packages/themes/src";
import { expect, type Page } from "@playwright/test";

export async function verifyStorage(ledger: Page) {
  const settings = await ledger.context().newPage();
  try {
    await settings.addInitScript(() => {
      Object.defineProperty(Object.getPrototypeOf(navigator.storage), "estimate", {
        configurable: true, value: async () => ({ usage: 50 * 1024 ** 2 }),
      });
    });
    await settings.goto("/app/settings?section=device");
    await settings.getByRole("link", { name: /Manage storage/ }).click();
    const appFiles = settings.getByRole("heading", { name: "Offline app files" }).locator("../..");
    await expect(appFiles).toContainText(/\d+\.\d+ MB/);
    const overview = appFiles.locator("..");
    await expect(overview.getByText("Offline app files and your saved data")).toBeVisible();
    const displayedMB = (text: string) => {
      const [, amount, unit] = text.match(/([\d.]+) (MB|KB|B)/)!;
      return Number(amount) / (unit === "MB" ? 1 : unit === "KB" ? 1024 : 1024 ** 2);
    };
    const files = displayedMB(await appFiles.innerText());
    const saved = displayedMB(await overview.getByRole("heading", { name: /Your saved data/ }).innerText());
    // Each MB value is independently rounded to one decimal place.
    expect(Math.abs(displayedMB(await overview.locator("strong").innerText()) - files - saved)).toBeLessThan(0.151);
    await overview.getByText("Browser storage estimate").click();
    await expect(overview.getByText(/Your browser estimates 50\.0 MB/)).toBeVisible();
    const appSize = await appFiles.textContent();
    const originalViewport = settings.viewportSize();
    await settings.setViewportSize({ width: 390, height: 320 });
    await settings.getByRole("button", { name: /Sam Test/ }).scrollIntoViewIfNeeded();
    expect(await settings.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await settings.getByRole("button", { name: /Sam Test/ }).press("Enter");
    await expect.poll(() => settings.evaluate(() => window.scrollY)).toBe(0);
    if (originalViewport) await settings.setViewportSize(originalViewport);
    const fortnight = settings.getByRole("radio", { name: /Older than 2 weeks/ });
    await expect(fortnight).toBeChecked();
    await expect(fortnight).toHaveClass(/bm-choice/);
    // Radix moves focus asynchronously and selects while the arrow is down.
    await fortnight.focus();
    await settings.keyboard.down("ArrowDown");
    const month = settings.getByRole("radio", { name: /Older than 30 days/ });
    await expect(month).toBeChecked();
    await settings.keyboard.up("ArrowDown");
    await settings.keyboard.down("ArrowUp");
    await expect(fortnight).toBeChecked();
    await settings.keyboard.up("ArrowUp");
    const clear = settings.getByRole("button", { name: /Clear approximately/ });
    for (const { id } of THEME_LIST) for (const dark of [false, true]) {
      const styles = await settings.addStyleTag({
        content: ":root {" + Object.entries(getThemeCssVariables(id, dark))
          .map(([key, value]) => key + ":" + value + " !important").join(";") + "}",
      });
      expect(await clear.evaluate(button => {
        const style = getComputedStyle(button);
        return style.color !== style.backgroundColor && document.body.scrollWidth <= innerWidth;
      }), id + (dark ? " dark" : " light")).toBe(true);
      await styles.evaluate(element => { element.parentNode?.removeChild(element); });
    }
    await clear.click();
    await settings.getByRole("button", { name: "Cancel" }).click();
    await expect(ledger.getByText("Past dinner")).toBeVisible();
    const confirm = async () => {
      await clear.click();
      await settings.getByRole("button", { name: "Clear local history" }).click();
      await expect(settings.getByText(/Cleared approximately/)).toBeVisible();
    };
    await ledger.context().setOffline(true);
    await confirm();
    await expect(appFiles).toHaveText(appSize!);
    await expect(settings.getByRole("button", { name: /Sam Test.*1 entry/ })).toBeVisible();
    await ledger.getByRole("button", { name: "Reload history" }).click();
    await expect(ledger.getByText("Coffee", { exact: true })).toBeVisible();
    await expect(ledger.getByText("Past dinner")).toHaveCount(0);
    await ledger.context().setOffline(false);
    await ledger.getByRole("button", { name: "Load older" }).click();
    await expect(ledger.getByText("Past dinner")).toBeVisible();
    await settings.getByRole("button", { name: "Refresh storage" }).click();
    await settings.getByRole("button", { name: "Clear older history" }).click();
    await settings.getByRole("radio", { name: /All saved history/ }).check();
    const all = settings.getByRole("checkbox", { name: "Select all" });
    await expect(all).toHaveClass(/bm-choice/);
    await all.press("Space");
    await expect(settings.getByRole("button", { name: "Nothing to clear" })).toBeDisabled();
    await settings.getByRole("checkbox", { name: /Sam Test/ }).check();
    await confirm();
    await expect(settings.getByText("No ledger entries saved on this device.")).toBeVisible();

    await ledger.bringToFront();
    await ledger.getByRole("link", { name: "Activity", exact: true }).click();
    await expect(ledger.getByText("Coffee", { exact: true })).toBeVisible({ timeout: 15_000 });
    await settings.getByRole("button", { name: "Refresh storage" }).click();
    await settings.getByRole("button", { name: /Manage Activity/ }).click();
    await confirm();
    await expect(ledger.getByRole("button", { name: "Reload history" })).toBeVisible();
    await expect(settings.getByRole("button", { name: /Manage Activity/ })).toHaveCount(0);
  } finally {
    await ledger.context().setOffline(false);
    await settings.close();
  }
}
