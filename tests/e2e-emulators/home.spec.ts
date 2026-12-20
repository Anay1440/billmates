import { expect, test } from "@playwright/test";
import { checkAmount } from "./common/checkAmount";
import { registerAndOnboard } from "./common/verification";
import { waitForOverlayDismissal } from "./common/navigation";

test("Home orders by expense time and Groups only counts my debts", async ({ page }) => {
  test.setTimeout(60000);
  const id = "order" + Date.now().toString(36);
  await registerAndOnboard(page, id + "@example.com", "Sam Test", id);
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Weekend");
  await page.getByRole("button", { name: "Add Priya & Dev" }).click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  const group = page.getByRole("region", { name: "Selected group details" });
  const link = page.getByRole("link", { name: /Weekend/ });

  async function addExpense(description: string, hour: string, includeMe: boolean) {
    await group.getByRole("button", { name: "Add expense" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Description").fill(description);
    await sheet.getByLabel("Amount").fill("300");
    await sheet.getByRole("button", { name: /Payers & split/ }).click();
    const payer = sheet.getByRole("combobox", { name: "Paid by" });
    await payer.click();
    await page.getByRole("option", { name: "Priya" }).click();
    await expect(payer).toBeFocused();
    const done = sheet.getByRole("button", { name: "Done" });
    if (!includeMe) {
      await sheet.getByRole("button", { name: "Split method" }).click();
      await sheet.getByRole("button", { name: /Sam Test/ }).click();
      await done.click();
    }
    await done.click();
    await sheet.getByRole("button", { name: /Metadata/ }).click();
    await sheet.getByRole("combobox", { name: "Hour" }).click();
    await page.getByRole("option", { name: hour, exact: true }).click();
    await done.click();
    await sheet.getByRole("button", { name: "Save expense" }).click();
    await expect(sheet).toBeHidden();
    await waitForOverlayDismissal(page);
    await expect(group.getByText(description, { exact: true })).toBeVisible();
  }

  await addExpense("Dinner", "19", false);
  await checkAmount(group.getByText(/Dev owes Priya/), "₹150", "positive");
  await page.getByRole("link", { name: "All groups" }).click();
  await expect(link).toContainText("Settled");
  await link.click();
  await addExpense("Breakfast", "08", true);
  await page.getByRole("link", { name: "All groups" }).click();
  await expect(link).toContainText("You owe ₹100");
  await expect(link).not.toContainText("members");
  await checkAmount(link, "₹100", "negative");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/home\/?$/);
  const homeGroups = page.getByRole("region", { name: "Your groups" });
  await expect(homeGroups).toBeVisible();
  await checkAmount(homeGroups.getByRole("link", { name: /Weekend/ }), "₹100", "negative");
  const rows = page.getByRole("region", { name: "Recent expenses" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Dinner");
  await expect(rows.last()).toContainText("Breakfast");
  await checkAmount(rows.last(), "₹100", "negative");
});
