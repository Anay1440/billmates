import { checkAmount } from "./common/checkAmount";
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

import { waitForOverlayDismissal } from "./common/navigation";
import { registerAndOnboard } from "./common/verification";

async function openImport(page: Page, project: string) {
  const unique = `${project}_${Date.now().toString(36)}`;
  const email = `p6.${unique}@example.com`;
  const username = `p6_${unique}`;

  // 1. Register & create a group with Priya & Dev.
  await registerAndOnboard(page, email, "Anay P6", username);
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Migration Trip");
  await page.getByRole("button", { name: "Add Priya & Dev" }).click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Migration Trip/ })).toBeVisible();

  const groupUrl = page.url();
  await expect(page.getByText("No entries yet. Add an expense or import existing records.", { exact: true })).toBeVisible();
  const shortcut = page.getByRole("link", { name: "Import expenses" });
  await expect(shortcut).toBeVisible();
  await checkImportLayout(page);
  await shortcut.press("Enter");
  await expect(page).toHaveURL(groupUrl + "/settings/import-export");
  await expect(page.getByLabel("Choose CSV / JSON")).toBeEnabled();
  await page.goBack();
  await expect(page).toHaveURL(groupUrl);

  // The settings route remains available independently of the empty ledger.
  await page.getByRole("button", { name: "Settings" }).click();
  const settingsLink = page.getByRole("link", { name: /Import \/ Export/ });
  await expect(settingsLink).toContainText("Import and export expenses");
  await settingsLink.click();
  await expect(page).toHaveURL(/\/app\/groups\/[^/]+\/settings\/import-export$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Import & export" })).toBeVisible();
}

async function checkImportLayout(page: Page) {
  for (const accent of ["Graphite", "Teal", "Indigo"]) {
    for (const dark of ["true", "false"]) {
      const fits = await page.evaluate(
        ({ accent, dark }) => {
          const root = document.documentElement;
          root.dataset.accent = accent;
          root.dataset.dark = dark;
          return root.scrollWidth <= root.clientWidth;
        },
        { accent, dark },
      );
      expect(fits, accent + " dark=" + dark).toBe(true);
    }
  }
}

test("match people locally and revisit settings before import", async ({ page }, testInfo) => {
  await openImport(page, testInfo.project.name);
  await page.getByLabel("Choose CSV / JSON").setInputFiles({
    name: "guests.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Description,Category,Cost,Currency,Alex,Sam\n2026-04-01,Hotel,Lodging,100,USD,50,-50",
    ),
  });
  const alex = page.getByRole("combobox", { name: "Map participant Alex" });
  const sam = page.getByRole("combobox", { name: "Map participant Sam" });
  await expect(alex).toBeVisible();
  await checkImportLayout(page);
  await expect(page.getByRole("button", { name: "BillMates JSON" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Splitwise CSV" })).toHaveCount(0);
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("previewImport")) requests.push(req.url());
  });
  await alex.click();
  await page.getByRole("option", { name: /Create guest/ }).click();
  await sam.click();
  await page.getByRole("option", { name: /Priya/ }).click();
  await expect(alex).toContainText("Create guest");
  expect(requests).toHaveLength(0);
  await page.getByRole("button", { name: "Review rows" }).click();
  await expect(page.getByRole("button", { name: "Import 1 ready row" })).toBeEnabled();
  expect(requests).toHaveLength(1);
  await checkImportLayout(page);
  await page.getByRole("button", { name: "Edit settings" }).click();
  await expect(alex).toContainText("Create guest");
  await expect(sam).toContainText("Priya");
  await page.getByRole("button", { name: "Review rows" }).click();
  await expect(page.getByRole("button", { name: "Import 1 ready row" })).toBeEnabled();
  expect(requests).toHaveLength(1);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("button", { name: "BillMates JSON" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Splitwise CSV" })).toBeVisible();
  await checkImportLayout(page);
});

test("filter Splitwise rows without changing the import plan", async ({ page }, testInfo) => {
  await openImport(page, testInfo.project.name);
  const splitwiseCsv = [
    "Date,Description,Category,Cost,Currency,Anay P6,Priya,Dev",
    "2026-04-01,Hotel Booking,Lodging,100.00,USD,50.00,-50.00,0.00",
    "2026-04-02,Priya settled up,Payment,12.00,USD,-10.00,10.00,0.00",
    "2026-04-03,Bad cost,Food,oops,USD,-10,10,0",
    "2026-04-04,Total balance, , ,USD,50,-50,0",
  ].join("\n");

  await page.getByLabel("Choose CSV / JSON").setInputFiles({
    name: "filters.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(splitwiseCsv),
  });
  await page.getByRole("button", { name: "Review rows" }).click();
  await expect(page.getByText(/Hotel Booking/)).toHaveCount(0);
  for (const [status, description] of [
    [/held 1/i, /Priya settled up/],
    [/invalid 1/i, /Bad cost/],
    [/skipped 1/i, /Total balance/],
  ] as const) {
    await expect(page.getByText(description)).toBeVisible();
    await page.getByRole("button", { name: status }).click();
    await expect(page.getByText(description)).toHaveCount(0);
  }
  await expect(page.getByText("No rows match the selected filters.")).toBeVisible();
  const ready = page.getByRole("button", { name: /^ready 1$/i });
  await ready.focus();
  await ready.press("Space");
  await expect(page.getByText(/Hotel Booking/)).toBeVisible();
  await ready.click();
  await expect(page.getByRole("button", { name: "Import 1 ready row" })).toBeEnabled();
});

test("Phase 6 Splitwise preview & import, group/settings export, and Home converted estimate", async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    locale: "en-IN",
  });
  const page = await context.newPage();

  await openImport(page, testInfo.project.name);
  const splitwiseCsv = [
    "Date,Description,Category,Cost,Currency,Anay P6,Priya,Dev",
    new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10) +
      ",Hotel Booking,Lodging,100.00,USD,50.00,-50.00,0.00",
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

  await expect(page.getByText(/Splitwise CSV · trip.csv/)).toBeVisible();

  await page.getByRole("switch", { name: /Assume one payer/ }).click();
  await page.getByRole("button", { name: "Review rows" }).click();
  await page.getByRole("button", { name: /^ready 1$/i }).click();
  await expect(page.getByText("imported net", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^ready 1$/i }).click();

  await page.getByRole("button", { name: "Import 1 ready row" }).click();
  await expect(page.getByText("Imported successfully")).toBeVisible({
    timeout: 15_000,
  });

  await expect(page.getByText(/Splitwise CSV · trip.csv/)).toHaveCount(0);
  const splitwiseDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Splitwise CSV" }).press("Enter");
  const file = await splitwiseDownload;
  expect(file.suggestedFilename()).toMatch(/-splitwise\.csv$/);
  const content = await readFile(await file.path(), "utf8");
  expect(content).toMatch(/^Date,Description,Category,Cost,Currency,/);
  expect(content).toContain(",Hotel Booking,Lodging,100.00,USD,");
  expect(content).toContain(",Total balance,,,USD,");
  expect(content).not.toContain("Priya settled up");

  const nativeCsvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "BillMates CSV" }).click();
  expect(await readFile(await (await nativeCsvDownload).path(), "utf8")).toContain("billmatesCsvVersion");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "BillMates JSON" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^billmates-group-.*\.json$/);

  // Back button returns to group settings rather than jumping straight to the group.
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/groups\/[^/]+\/settings$/);
  await page.getByRole("link", { name: "Back to group" }).click();

  await expect(page.getByText("Hotel Booking")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Load older", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Import expenses" })).toHaveCount(0);
  await page.getByRole("button", { name: "Load older", exact: true }).click();
  // 3. Inspect the imported_net expense in the group list and verify ExpenseDetailModal labeling.
  await expect(page.getByText("Imported net entry (payer & shares unknown)")).toBeVisible();
  await page.getByRole("button", { name: /Hotel Booking/ }).click();
  await expect(page.getByText("Imported net impact")).toBeVisible();
  await expect(page.getByText("+$50")).toBeVisible();
  await expect(page.getByText("-$50")).toBeVisible();
  await page.getByRole("button", { name: "Close expense details" }).click();
  await waitForOverlayDismissal(page);

  // 4. Visit Home and confirm USD balance stays separate without cluttered helper text.
  await page.goto("/app/home");
  await page.getByText("Balance details").click();
  const trip = page.getByRole("link", { name: /Migration Trip/ });
  await expect(trip).toContainText("You are owed $50");
  await checkAmount(trip, "$50", "positive");
  await expect(page.getByRole("button", { name: /Hotel Booking/ })).toHaveCount(0);
  await expect(
    page.getByText(/Estimated combined total \(informational only\)|Combined estimate unavailable/),
  ).toHaveCount(0);
  await expect(
    page.getByText(/Actual debts and repayments always remain in their original currencies/i),
  ).toHaveCount(0);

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
