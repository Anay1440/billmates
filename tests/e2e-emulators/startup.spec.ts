import { expect, test } from "@playwright/test";
import { registerAndOnboard } from "./common/verification";

test("installed Home shows saved groups during auth and then refreshes", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const id = "warm" + Date.now().toString(36);
  await registerAndOnboard(page, id + "@example.com", "Warm Start", id);

  async function addGroup(name: string, withExpense = false) {
    const tab = await context.newPage();
    await tab.goto("/app/groups?create=1");
    await tab.getByLabel("Group name").fill(name);
    await tab.getByRole("button", { name: "Add Priya & Dev" }).click();
    await tab
      .getByRole("button", { name: "Create group", exact: true })
      .click();
    await expect(tab.getByRole("heading", { name })).toBeVisible();
    if (withExpense) {
      const group = tab.getByRole("region", { name: "Selected group details" });
      await group.getByRole("button", { name: "Add expense" }).click();
      await tab.getByLabel("Description").fill("Train tickets");
      await tab.getByLabel("Amount").fill("300");
      await tab.getByRole("button", { name: "Save expense" }).click();
      await expect(page.getByText("Train tickets")).toBeVisible();
    }
    await tab.close();
  }

  await addGroup("Saved trip", true);
  const balance = page.locator(
    'section[aria-labelledby="overall-balance-heading"]',
  );
  await expect(balance).toContainText("200");
  await expect(page.getByText("Saved trip", { exact: true })).toBeVisible();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (String(input).includes("accounts:lookup")) {
        await new Promise<void>((resolve) => {
          window.addEventListener("resume-auth", () => resolve(), {
            once: true,
          });
        });
      }
      return original(input, init);
    };
  });
  await page.reload();
  await expect(page.getByText("Refreshing saved data…")).toBeVisible();
  await expect(
    page.locator("[inert]").getByText("Saved trip", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("[inert]").getByText("Train tickets"),
  ).toBeVisible();
  await expect(balance).toContainText("200");
  await addGroup("New trip");
  await expect(page.getByText("New trip")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("resume-auth")));
  await expect(page.getByText("New trip")).toBeVisible();
  await expect(page.getByText("Refreshing saved data…")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Hi, Warm Start" }),
  ).toBeVisible();
});
