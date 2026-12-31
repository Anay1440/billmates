import { THEME_LIST, getThemeCssVariables } from "../../../packages/themes/src";
import { expect, type Page } from "@playwright/test";

export async function verifyStorage(ledger: Page) {
  const settings = await ledger.context().newPage();
  try {
    await settings.goto("/app/settings?section=device");
    await settings.getByRole("link", { name: /Manage storage/ }).click();
    await settings.getByRole("button", { name: /Sam Test/ }).press("Enter");
    await expect(settings.getByRole("radio", { name: /Older than 2 weeks/ })).toBeChecked();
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
    await settings.getByRole("checkbox", { name: "Select all" }).uncheck();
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
