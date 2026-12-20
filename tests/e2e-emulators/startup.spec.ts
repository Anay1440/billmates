import { expect, test } from "@playwright/test";
import { registerAndOnboard } from "./common/verification";

test("cached navigation and draft entry work while authentication is stalled", async ({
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
      await expect(tab.getByText("Train tickets")).toBeVisible();
    }
    await tab.close();
  }

  await addGroup("Saved trip", true);
  const balance = page.locator(
    'section[aria-labelledby="overall-balance-heading"]',
  );
  await expect(balance).toContainText("200");
  await page.getByText("Balance details").click();
  await expect(page.getByText("Saved trip", { exact: true })).toBeVisible();
  // A rendered balance can precede the IndexedDB commit, especially on WebKit.
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("billmates-offline-v1");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const snapshots = db.transaction("snapshots").objectStore("snapshots");
        const request = snapshots.index("key").get("home_balances");
        request.onsuccess = () => resolve(request.result?.data[0]?.netMinor === 20000);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  })).toBe(true);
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
  await expect(page.getByText("Offline", { exact: true })).toBeVisible();
  await page.getByText("Balance details").press("Enter");
  await expect(balance).toContainText("200");
  await addGroup("New trip");
  await expect(page.getByText("New trip")).toHaveCount(0);
  const trip = page.getByRole("link", { name: /Saved trip/ });
  await trip.press("Enter");
  const group = page.getByRole("region", { name: "Selected group details" });
  const add = group.getByRole("button", { name: "Add expense" });
  await add.click();
  await page.getByLabel("Description").fill("Station snacks");
  await page.getByLabel("Amount").fill("90");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText("1 pending sync")).toBeVisible();
  await expect(page.getByText("Refreshing saved data…")).toBeVisible();
  await add.click();
  await page.getByLabel("Description").fill("Keep typing");
  const transition = await page.evaluateHandle(() => {
    const state = { offlineOnly: false };
    const observer = new MutationObserver(() => {
      const banner = document.querySelector('main > [role="status"]')?.textContent;
      if (!banner?.includes("Offline")) observer.disconnect();
      else if (!banner.includes("Refreshing saved data…")) state.offlineOnly = true;
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.dispatchEvent(new Event("resume-auth"));
    return state;
  });
  await expect(page.getByText("Offline", { exact: true })).toHaveCount(0);
  expect(await transition.jsonValue()).toEqual({ offlineOnly: false });
  await expect(page.getByLabel("Description")).toHaveValue("Keep typing");
  await page.getByRole("button", { name: "Close add expense" }).click();
  await expect(page.getByText("1 pending sync")).toHaveCount(0);
  await page.getByRole("link", { name: "Activity", exact: true }).click();
  await expect(page.getByText("Station snacks", { exact: true })).toHaveCount(1);
  await page.getByRole("link", { name: "Groups", exact: true }).click();
  await expect(page.getByText("New trip")).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByText("Refreshing saved data…")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Hi, Warm Start" }),
  ).toBeVisible();
});
