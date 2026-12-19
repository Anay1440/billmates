import { test, expect, type Page } from "@playwright/test";

import { verifyEmailInEmulator } from "./common/verification";

async function registerAndOnboard(
  page: Page,
  email: string,
  displayName: string,
  username: string,
) {
  await page.goto("/auth?mode=register");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("StrongPass123!");
  await page
    .locator("form")
    .getByRole("button", { name: "Create account" })
    .click();
  await expect(page).toHaveURL(/\/verify-email/);
  await verifyEmailInEmulator(email);
  await page.getByRole("button", { name: "I’ve verified my email" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Display name").fill(displayName);
  await page.getByLabel("Unique username").fill(username);
  await page.getByLabel("Default currency").click();
  await page.getByRole("option", { name: /^INR/ }).click();
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/app\/home/);
}

test("Phase 6 Splitwise preview & import, group/settings export, and Home converted estimate", async ({
  browser,
}, testInfo) => {
  const unique = `${testInfo.project.name}_${Date.now().toString(36)}`;
  const email = `p6.${unique}@example.com`;
  const username = `p6_${unique}`;

  const context = await browser.newContext({
    locale: "en-IN",
  });
  const page = await context.newPage();

  // 1. Register & create a group with Priya & Dev.
  await registerAndOnboard(page, email, "Anay P6", username);
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Migration Trip");
  await page.getByRole("button", { name: "Add Priya & Dev" }).click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Migration Trip/ }),
  ).toBeVisible();

  // 2. Open Import / Export modal, preview a Splitwise CSV with an imported_net row + held repayment.
  await page.getByRole("button", { name: "Import / Export" }).click();
  await expect(
    page.getByRole("heading", { name: "Import & export" }),
  ).toBeVisible();

  const splitwiseCsv = [
    "Date,Description,Category,Cost,Currency,Anay P6,Priya,Dev",
    "2026-04-01,Hotel Booking,Lodging,100.00,USD,50.00,-50.00,0.00",
    "2026-04-02,Priya settled up,Payment,12.00,USD,-10.00,10.00,0.00",
  ].join("\n");

  await page.getByLabel("Choose CSV / JSON").setInputFiles({
    name: "broken.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(splitwiseCsv + ",extra"),
  });
  await expect(page.getByText(/expected 8 columns, found 9/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Import 1 ready/ })).toHaveCount(0);

  await page.getByLabel("Choose CSV / JSON").setInputFiles({
    name: "trip.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(splitwiseCsv),
  });

  await expect(page.getByText("Detected: Splitwise CSV")).toBeVisible();
  await expect(page.getByText(/1 ready · 1 held/)).toBeVisible();
  await page.getByRole("checkbox", { name: /Assume one payer/ }).uncheck();
  await expect(page.getByText("imported net", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Import 1 ready row(s)" }).click();
  await expect(page.getByText("Imported successfully")).toBeVisible({
    timeout: 15_000,
  });

  await expect(page.getByText("Detected: Splitwise CSV")).toHaveCount(0);
  // Trigger group JSON export download cleanly inside modal.
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^billmates-group-.*\.json$/);

  await page.getByRole("button", { name: "Close import and export" }).click();

  // 3. Inspect the imported_net expense in the group list and verify ExpenseDetailModal labeling.
  await expect(
    page.getByText("Imported net entry (payer & shares unknown)"),
  ).toBeVisible();
  await page.getByRole("button", { name: /Hotel Booking/ }).click();
  await expect(page.getByText("Imported net impact")).toBeVisible();
  await expect(page.getByText("+$50")).toBeVisible();
  await expect(page.getByText("-$50")).toBeVisible();
  await page.getByRole("button", { name: "Close expense details" }).click();

  // 4. Visit Home and confirm USD balance stays separate while informational estimate is labeled.
  await page.goto("/app/home");
  await expect(page.getByText(/You are owed \$50/).first()).toBeVisible();
  await expect(
    page.getByText(
      /Estimated combined total \(informational only\)|Combined estimate unavailable/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      /Actual debts and repayments always remain in their original currencies/i,
    ),
  ).toBeVisible();

  // 5. Visit Settings and verify account CSV export works.
  await page.goto("/app/settings");
  await page.getByRole("link", { name: /^Export data/ }).click();
  const csvDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const csvDownload = await csvDownloadPromise;
  expect(csvDownload.suggestedFilename()).toMatch(/^billmates-export-.*\.csv$/);

  await page.goto("/app/activity");
  await expect(page.getByText("Imported · 1 record")).toBeVisible();
  await expect(page.getByText("Hotel Booking")).toHaveCount(0);

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Undo import", exact: true }).click();
  await expect(page.getByText("Import undone · 1 record")).toBeVisible();
  await context.close();
});
