import { expect, test, type Page } from "@playwright/test";
import { registerAndOnboard } from "./common/verification";
import { waitForOverlayDismissal } from "./common/navigation";

async function setup(page: Page) {
  const id = "bill" + Date.now().toString(36);
  await registerAndOnboard(page, id + "@example.com", "Sam Test", id);
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Dinner");
  const member = page.locator("#create-group-member");
  await member.fill("Dev");
  await member.press("Enter");
  await expect(member).toHaveValue("");
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  const group = page.getByRole("region", { name: "Selected group details" });
  const add = group.getByRole("button", { name: "Add expense" });
  await add.click();
  const sheet = page.getByRole("dialog", { name: "Add expense" });
  const click = (name: string) => sheet.getByRole("button", { name, exact: true }).click();
  return { sheet, group, add, click };
}

test("calculator, quick splits, drafts, duplicate and undo", async ({ page }) => {
  const { sheet, group, add, click } = await setup(page);
  await sheet.getByLabel("Description").fill("Lunch");
  const details = sheet.locator('[data-panel="Details"]');
  await expect(details).toContainText("Food & Dining");
  await details.click();
  await sheet.getByRole("combobox", { name: "Category", exact: true }).click();
  await page.getByRole("option", { name: "Travel", exact: true }).click();
  await click("Done");
  await sheet.getByLabel("Description").fill("Pizza");
  await expect(details).toContainText("Travel");
  await expect(sheet.getByLabel("With")).toBeVisible();
  await sheet.getByLabel("Amount").fill("1035");
  await expect(sheet.getByRole("button", { name: "Calculator for total" })).toHaveCount(0);
  await expect(sheet.getByLabel("Amount")).toHaveValue("1035");
  await sheet.locator('[data-panel="Split"]').click();
  await click("All Dev’s");
  await click("Done");
  await expect(sheet.getByText(/You get back/)).toContainText("1,035");
  await click("Close add expense");
  await expect(page.getByRole("alertdialog", { name: "Keep unfinished expense?" })).toHaveCount(0);
  await waitForOverlayDismissal(page);
  await add.click();
  await expect(sheet.getByLabel("Description")).toHaveValue("Pizza");
  await expect(sheet.getByRole("button", { name: "Discard", exact: true })).toBeVisible();
  await expect(sheet.getByText(/You get back/)).toContainText("1,035");
  await sheet.locator('[data-panel="Split"]').click();
  await expect(sheet.getByRole("button", { name: "Percentage", exact: true })).toHaveText("Percent");
  await click("Exact");
  const mine = sheet.getByLabel("Exact share for You");
  const arithmetic = sheet.getByRole("group", { name: "Arithmetic" });
  await expect(sheet.getByRole("button", { name: /Lock |Auto remainder|Calculator for/ })).toHaveCount(0);
  await expect(arithmetic).toHaveCount(0);
  await mine.fill("500");
  await arithmetic.getByRole("button", { name: "+", exact: true }).click();
  await expect(mine).toBeFocused();
  await mine.pressSequentially("35");
  await arithmetic.getByRole("button", { name: /^=/ }).click();
  await expect(mine).toHaveValue("535");
  await click("Fill remaining ₹500 for Dev");
  await expect(sheet.getByLabel("Exact share for Dev")).toHaveValue("500");
  await expect(arithmetic).toHaveCount(0);
  await click("Done");
  await click("Save expense");
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);
  await group.getByRole("button", { name: /Pizza/ }).click();
  await page.getByRole("button", { name: "Duplicate expense" }).click();
  await expect(sheet.getByLabel("Amount")).toHaveValue("1035");
  await sheet.getByLabel("Description").fill("Second dinner");
  await click("Save expense");
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Expense change undone")).toBeVisible();
  await expect(group.getByRole("button", { name: /Second dinner/ })).toHaveCount(0);
  await expect(group.getByRole("button", { name: /Pizza/ })).toHaveCount(1);
});

test("saves and reopens itemized quantities and percentage tax", async ({ page }) => {
  const { sheet, group, click } = await setup(page);
  await sheet.getByLabel("Description").fill("Cafe");
  await sheet.locator('[data-panel="Split"]').click();
  await click("Itemized");
  await expect(sheet.getByRole("button", { name: "Scan receipt" })).toHaveCount(0);
  await expect(sheet.getByText("Use the last item’s people for new items")).toHaveCount(0);
  await sheet.getByLabel("Item 1 description").fill("Coffee");
  await sheet.getByLabel("Item 1 amount").fill("120");
  await sheet.getByLabel("Item 1 quantity").fill("2");
  await click("Dev");
  await expect(sheet.getByRole("button", { name: "Dev", exact: true })).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => {
    (window as unknown as { __origRandomUUID?: unknown }).__origRandomUUID = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  });
  await click("Add item");
  await expect(sheet.getByLabel("Item 2 description")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "You", exact: true }).nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByRole("button", { name: "Dev", exact: true }).nth(1)).toHaveAttribute("aria-pressed", "true");
  await click("Duplicate item 1");
  await expect(sheet.getByLabel("Item 3 description")).toHaveValue("Coffee");
  await expect(sheet.getByRole("button", { name: "Dev", exact: true }).nth(2)).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => {
    Object.defineProperty(crypto, "randomUUID", {
      value: (window as unknown as { __origRandomUUID?: unknown }).__origRandomUUID,
      configurable: true,
    });
  });
  await click("Remove item 3");
  await click("Remove item 2");
  await click("Dev");
  await click("Use percentage for Tax");
  await sheet.getByLabel("Tax", { exact: true }).fill("10");
  await click("Done");
  await click("Save expense");
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);
  await group.getByRole("button", { name: /Cafe/ }).click();
  await page.getByRole("button", { name: "Edit expense", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit expense" });
  await edit.locator('[data-panel="Split"]').click();
  await expect(edit.getByLabel("Item 1 quantity")).toHaveValue("2");
  await expect(edit.getByLabel("Tax", { exact: true })).toHaveValue("10");
  await expect(edit.getByLabel("Use percentage for Tax")).toHaveAttribute("aria-pressed", "true");
});
