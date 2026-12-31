import { verifyStorage } from "./common/manageStorage";
import { checkOlderHistory, savedExpense, seedOldHistory } from "./common/ledgerHistory";
import { expect, test } from "@playwright/test";
import { checkAmount } from "./common/checkAmount";
import { registerAndOnboard } from "./common/verification";
import { waitForOverlayDismissal } from "./common/navigation";

test("Home details link to my outstanding group balance", async ({ page }) => {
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
    const payer = sheet.getByRole("button", { name: /^Paid by/ });
    await payer.click();
    await page.getByRole("button", { name: "Priya", exact: true }).click();
    await expect(payer).toBeFocused();
    const done = sheet.getByRole("button", { name: "Done" });
    if (!includeMe) {
      await sheet.getByRole("button", { name: /^Split/ }).click();
      await sheet.getByRole("button", { name: "You", exact: true }).click();
      await done.click();
    }
    await sheet.getByRole("button", { name: /Date & category/ }).click();
    await sheet.getByRole("button", { name: "Time", exact: true }).click();
    const timeDialog = page.getByRole("dialog", { name: "Choose time" });
    const hourNum = Number(hour);
    await timeDialog
      .getByRole("button", { name: hourNum >= 12 ? "PM" : "AM", exact: true })
      .click();
    await timeDialog
      .getByRole("button", {
        name: String(hourNum % 12 === 0 ? 12 : hourNum % 12),
        exact: true,
      })
      .click();
    await timeDialog.getByRole("button", { name: "Done", exact: true }).click();
    await done.click();
    await sheet.getByRole("button", { name: "Save expense" }).click();
    await expect(sheet).toBeHidden();
    await waitForOverlayDismissal(page);
    await expect(group.getByText(description, { exact: true })).toBeVisible();
  }

  await addExpense("Dinner", "19", false);
  await checkAmount(group.getByText(/Dev owes Priya/), "₹150", "negative");
  await group.getByRole("button", { name: "Balances" }).click();
  await checkAmount(group.getByText(/Is owed ₹150/), "₹150", "positive");
  await checkAmount(group.getByText(/Owes ₹150/), "₹150", "negative");
  await page.getByRole("link", { name: "All groups" }).click();
  await expect(link).toContainText("Settled");
  await link.click();
  const breakfast = savedExpense(page);
  await addExpense("Breakfast", "08", true);
  const previous = await seedOldHistory(await breakfast);
  await page.getByRole("link", { name: "All groups" }).click();
  await expect(link).toContainText("You owe ₹100");
  await expect(link).not.toContainText("members");
  await checkAmount(link, "₹100", "negative");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/home\/?$/);
  const homeGroups = page.getByRole("region", { name: "Your groups" });
  await expect(homeGroups).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Recent expenses" })).toHaveCount(0);
  await expect(link).toBeHidden();
  await page.getByText("Balance details").press("Enter");
  await checkAmount(link, "₹100", "negative");
  for (const accent of ["Graphite", "Teal", "Indigo"]) {
    for (const dark of ["true", "false"]) {
      const fits = await page.evaluate(({ accent, dark }) => {
        const root = document.documentElement;
        root.dataset.accent = accent;
        root.dataset.dark = dark;
        return root.scrollWidth <= root.clientWidth;
      }, { accent, dark });
      expect(fits).toBe(true);
      await checkAmount(link, "₹100", "negative");
    }
  }
  await link.press("Enter");
  await expect(group).toBeVisible();
  await expect(group.getByText("Breakfast", { exact: true })).toBeVisible();
  await checkOlderHistory(page, previous);
});

test("Groups directory lists unsettled groups before settled ones and searches by name", async ({
  page,
}) => {
  test.setTimeout(90000);
  const id = "dir" + Date.now().toString(36);
  await registerAndOnboard(page, id + "@example.com", "Sam Test", id);

  async function createGroup(name: string) {
    await page.goto("/app/groups?create=1");
    await page.getByLabel("Group name").fill(name);
    await page.getByRole("button", { name: "+ Add Priya & Dev (test members)" }).click();
    await page.getByRole("button", { name: "Create group", exact: true }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }

  await createGroup("Settled Stay");
  await createGroup("Goa trip");
  const group = page.getByRole("region", { name: "Selected group details" });
  await group.getByRole("button", { name: "Add expense" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Description").fill("Lunch");
  await sheet.getByLabel("Amount").fill("300");
  await sheet.getByRole("button", { name: "Save expense" }).click();
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);
  await page.getByRole("link", { name: "All groups" }).click();

  const list = page.getByRole("navigation", { name: "Group list" });
  await expect(list.getByRole("link")).toHaveText([/Personal/, /Goa trip/, /Settled Stay/]);
  await expect(page.getByRole("heading", { name: "Unsettled (1)", level: 2, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Settled (1)", level: 2, exact: true })).toBeVisible();
  const unsettled = page.getByRole("region", { name: "Unsettled (1)", exact: true });
  const settled = page.getByRole("region", { name: "Settled (1)", exact: true });
  await expect(unsettled.getByRole("link", { name: /Goa trip/ })).toBeVisible();
  await expect(unsettled.getByRole("link", { name: /Settled Stay/ })).toHaveCount(0);
  await expect(settled.getByRole("link", { name: /Settled Stay/ })).toBeVisible();
  await expect(settled.getByRole("link", { name: /Goa trip/ })).toHaveCount(0);

  const search = page.getByRole("searchbox", { name: "Search groups" });
  await search.fill("goa");
  await expect(list.getByRole("link")).toHaveText([/Goa trip/]);
  await expect(page.getByRole("heading", { name: /^Settled/, level: 2 })).toHaveCount(0);
  await search.fill("zzz");
  await expect(page.getByText("No groups match your search.")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(list.getByRole("link")).toHaveText([/Personal/, /Goa trip/, /Settled Stay/]);
});

test("Home opens the accepted friend's standalone ledger", async ({ page, browser }, testInfo) => {
  test.setTimeout(90000);
  const id = Date.now().toString(36);
  const email = "alex" + id + "@example.com";
  await registerAndOnboard(page, email, "Alex Test", "alex" + id);
  const peer = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  try {
    const sam = await peer.newPage();
    await registerAndOnboard(sam, "sam" + id + "@example.com", "Sam Test", "sam" + id);
    await sam.goto("/app/friends/add");
    await sam.getByRole("combobox", { name: "Search for a friend or guest" }).fill(email);
    await sam.getByRole("option", { name: /Alex Test/ }).click();
    await expect(sam).toHaveURL(/\/app\/friends\?tab=requests$/);
  } finally {
    await peer.close();
  }
  await page.goto("/app/friends");
  await page.getByRole("button", { name: /^Requests(?: \d+)?$/ }).click();
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(page.getByText("No pending friend requests.")).toBeVisible();
  await page.getByRole("button", { name: "Friends", exact: true }).click();
  await page.getByRole("link", { name: /Sam Test/ }).click();
  await page.getByRole("main").getByRole("button", { name: "Add expense" }).click();
  const coffee = savedExpense(page);
  await page.getByLabel("Description").fill("Coffee");
  await page.getByLabel("Amount").fill("100");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText("Coffee", { exact: true })).toBeVisible();
  await waitForOverlayDismissal(page);
  await seedOldHistory(await coffee);
  const ledger = page.url();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByText("Balance details").click();
  const row = page.getByRole("link", { name: /Sam Test/ });
  await checkAmount(row, "₹50", "positive");
  await row.click();
  await expect(page).toHaveURL(ledger);
  await checkOlderHistory(page);
  await expect(page.getByText("Coffee", { exact: true })).toBeVisible();
  await verifyStorage(page);
});

test("Home opens the guest directory for an unclaimed guest", async ({ page }) => {
  test.setTimeout(60000);
  const id = "guest" + Date.now().toString(36);
  await registerAndOnboard(page, id + "@example.com", "Sam Test", id);
  await page.goto("/app/friends/add");
  await page.getByRole("combobox", { name: "Search for a friend or guest" }).fill("Dev Test");
  await page.getByRole("option", { name: /Dev Test.*guest/i }).click();
  await expect(page).toHaveURL(/\/app\/friends$/);
  const guests = page.getByRole("button", { name: "Guests", exact: true });
  await guests.click();
  await expect(page.getByText("Dev Test", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("region", { name: "Quick actions" }).getByRole("button", { name: /Add expense/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("With").click();
  await sheet.getByRole("option", { name: /Dev Test/ }).click();
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await sheet.getByLabel("Description").fill("Coffee");
  await sheet.getByLabel("Amount").fill("100");
  await sheet.getByRole("button", { name: "Save expense" }).click();
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);
  await page.getByText("Balance details").click();
  await page.getByRole("link", { name: /Dev Test/ }).click();
  await expect(guests).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("navigation", { name: "Friend list" })).toContainText("Owes you ₹50");
  await expect(page.getByText("Dev Test", { exact: true })).toBeVisible();
});
