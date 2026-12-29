import { expect, test } from "@playwright/test";
import { registerAndOnboard } from "./common/verification";
import { waitForOverlayDismissal } from "./common/navigation";

test("large groups can filter shares and reopen a payer-only expense", async ({ page }) => {
  test.setTimeout(60000);
  const id = "split" + Date.now().toString(36);
  await registerAndOnboard(page, id + "@example.com", "Sam Test", id);
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Cinema");
  const member = page.locator("#create-group-member");
  for (const name of ["Priya", "Dev", "Dana", "Jo", "Kiran", "Ana", "Rohan"]) {
    await member.fill(name);
    await member.press("Enter");
    await expect(member).toHaveValue("");
    await expect(page.getByRole("button", { name: "Remove " + name, exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  const group = page.getByRole("region", { name: "Selected group details" });
  await group.getByRole("button", { name: "Add expense" }).click();
  const sheet = page.getByRole("dialog", { name: "Add expense" });
  await sheet.getByLabel("Amount").fill("1200");
  await sheet.getByLabel("Description").fill("Tickets");
  await sheet.getByRole("button", { name: /^Split/ }).click();
  const clear = sheet.getByRole("button", { name: "Clear everyone", exact: true });
  const select = sheet.getByRole("button", { name: "Select everyone", exact: true });
  await expect(clear).toBeInViewport();
  await clear.click();
  await expect(sheet.getByRole("alert")).toContainText("0 of 8 selected");
  await expect(sheet.getByRole("button", { name: "Done" })).toBeDisabled();
  await select.press("Enter");
  await expect(sheet.getByRole("status")).toContainText("8 of 8 selected");
  await clear.click();
  for (const name of ["Priya", "Dev"]) {
    await sheet.getByLabel("Search people").fill(name);
    await sheet.getByRole("button", { name, exact: true }).click();
  }
  await expect(sheet.getByRole("status")).toContainText("2 of 8 selected");
  await expect(select).toBeInViewport();
  await sheet.getByLabel("Search people").clear();
  await sheet.getByLabel("Included only").check();
  await expect(sheet.getByRole("button", { name: "You", exact: true })).toHaveCount(0);
  await expect(sheet.getByText("₹600", { exact: true })).toHaveCount(2);
  for (const accent of ["Graphite", "Indigo", "Teal"]) {
    for (const dark of ["true", "false"]) {
      await page.evaluate(
        ([accent, dark]) => {
          document.documentElement.dataset.accent = accent;
          document.documentElement.dataset.dark = dark;
        },
        [accent, dark],
      );
      expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(sheet.getByRole("button", { name: "Done" })).toBeInViewport();
    }
  }
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.getByRole("button", { name: "Save expense" }).click();
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);
  await group.getByRole("button", { name: /Tickets/ }).click();
  await page.getByRole("button", { name: "Edit expense", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit expense" });
  await expect(edit.getByRole("button", { name: /^Paid by/ })).toContainText("You");
  await edit.getByRole("button", { name: /^Split/ }).click();
  await expect(edit.getByRole("button", { name: "You", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(edit.getByText("₹600", { exact: true })).toHaveCount(2);
  await edit.getByRole("button", { name: "Exact", exact: true }).click();
  await edit.getByLabel("Exact share for Dev").clear();
  await edit.getByLabel("Exact share for Priya").fill("400");
  await edit.getByRole("button", { name: "Fill remaining ₹800 for Dev" }).click();
  await expect(edit.getByLabel("Exact share for Dev")).toHaveValue("800");
  await edit.getByRole("button", { name: "Shares", exact: true }).click();
  await edit.getByLabel("Shares for You", { exact: true }).fill("0");
  await edit.getByLabel("Shares for Dev", { exact: true }).fill("1.5");
  await edit.getByRole("button", { name: "Done" }).click();
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toBeHidden();
  await waitForOverlayDismissal(page);
  await group.getByRole("button", { name: /Tickets/ }).click();
  await page.getByRole("button", { name: "Edit expense", exact: true }).click();
  await edit.getByRole("button", { name: /^Split/ }).click();
  await expect(edit.getByLabel("Shares for You", { exact: true })).toHaveValue("0");
  await expect(edit.getByLabel("Shares for Dev", { exact: true })).toHaveValue("1.5");
});
