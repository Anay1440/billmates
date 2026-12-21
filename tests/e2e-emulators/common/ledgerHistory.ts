import { verifyHistoryRecovery } from "./historyRecovery";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { expect, type Page, type Response } from "@playwright/test";
import { collection, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import type { ExpenseRecord } from "../../../packages/schemas/src";
import { formatLoadedRange, loadedDateRange, twoWeekWindow } from "../../../apps/web/src/common/dateWindow";

export function savedExpense(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/createExpense"),
  );
}

function localDaysAgo(now: Date, days: number) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
}

export async function seedOldHistory(response: Response) {
  const expense: ExpenseRecord = (await response.json()).result.expense;
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates",
    firestore: { host: "127.0.0.1", port: 8080 },
  });
  const now = new Date();
  const prev = twoWeekWindow(now, 1);
  const older2 = twoWeekWindow(now, 3);
  const distant = localDaysAgo(now, 120);
  const atMid = (window: { since: string; until: string }) =>
    new Date(
      Date.parse(window.since) +
        Math.floor((Date.parse(window.until) - Date.parse(window.since)) / 2),
    ).toISOString();

  const expenseId = expense.expenseId + "_past";
  const settlementId = expense.expenseId + "_paid";
  try {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const batch = writeBatch(db);
      const prevMid = atMid(prev);
      batch.set(doc(db, "expenses", expenseId), {
        ...expense,
        expenseId,
        description: "Past dinner",
        expenseDate: new Date(Date.parse(prev.since) + 60_000).toISOString(),
      });
      batch.set(doc(db, "settlements", settlementId), {
        settlementId,
        scopeId: expense.scopeId,
        scopeType: expense.scopeType,
        groupId: expense.groupId,
        groupName: expense.groupName,
        currency: expense.currency,
        amountMinor: 100,
        note: "Past repayment",
        fromPersonId: expense.participantIds[0],
        fromName: "Alex",
        toPersonId: expense.participantIds[1],
        toName: "Sam",
        authorizedUids: expense.authorizedUids,
        status: "active",
        sourceChannel: "web",
        sourceLabel: "Web",
        createdBy: expense.createdBy,
        createdByName: expense.createdByName,
        createdAt: expense.createdAt,
        updatedAt: expense.createdAt,
        settlementDate: new Date(Date.parse(prev.since) + 120_000).toISOString(),
      });
      for (let i = 0; i < 26; i++) {
        const id = expenseId + "_" + i;
        batch.set(doc(db, "expenses", id), {
          ...expense,
          expenseId: id,
          description: "Busy dinner " + i,
          expenseDate: prevMid,
        });
      }
      // Leave period 2 empty; place one entry in period 3.
      batch.set(doc(db, "expenses", expenseId + "_further"), {
        ...expense,
        expenseId: expenseId + "_further",
        description: "Further back",
        expenseDate: atMid(older2),
      });
      // Place a distant entry ~120 days ago for automatic date-filter fetching.
      batch.set(doc(db, "expenses", expenseId + "_distant"), {
        ...expense,
        expenseId: expenseId + "_distant",
        description: "Distant trip",
        expenseDate: new Date(distant.getTime() + 12 * 3600_000).toISOString(),
      });
      // Emulate the transactional invalidation for the backdated fixture.
      const change = doc(collection(db, "ledgerChanges"));
      batch.set(expense.groupId ? doc(db, "ledgerHeads", expense.groupId)
        : doc(db, "users", expense.createdBy, "ledgerHeads", "friend"), { token: change.id, committed: serverTimestamp() });
      batch.set(change, {
        feeds: [JSON.stringify([expense.groupId, expense.groupId ? null : expense.createdBy, false])],
        removed: [], committed: serverTimestamp(), collection: "expenses", id: expenseId,
        date: prevMid,
      });
      await batch.commit();
    });
    return expense;
  } finally {
    await env.cleanup();
  }
}

async function correctPastDinner(expense: ExpenseRecord, version = 2) {
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates", firestore: { host: "127.0.0.1", port: 8080 },
  });
  try {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const batch = writeBatch(db);
      const id = expense.expenseId + "_past";
      const date = twoWeekWindow(new Date(), version === 5 ? 3 : 1).since;
      batch.update(doc(db, "expenses", id), {
        description: version === 2 ? "Corrected dinner" : "Live correction",
        version, status: version === 4 ? "deleted" : "active", expenseDate: date,
      });
      const change = doc(collection(db, "ledgerChanges"));
      batch.set(doc(db, "ledgerHeads", expense.groupId!), { token: change.id, committed: serverTimestamp() });
      batch.set(change, {
        feeds: [JSON.stringify([expense.groupId, null, false])],
        removed: [], committed: serverTimestamp(), collection: "expenses", id,
        date,
      });
      await batch.commit();
    });
  } finally {
    await env.cleanup();
  }
}

export async function checkOlderHistory(page: Page, expense?: ExpenseRecord) {
  const now = new Date();
  const older = page.getByRole("button", {
    name: "Load older",
    exact: true,
  });
  await expect(older).toBeEnabled();
  await expect(
    page.getByText("Loaded " + formatLoadedRange(loadedDateRange(now, 0))),
  ).toBeVisible();
  await expect(page.getByText("Past dinner")).toHaveCount(0);
  await expect(page.getByText("Past repayment")).toHaveCount(0);
  await expect(page.getByText("Distant trip")).toHaveCount(0);

  // Loading previous 2 weeks returns ALL 26 tied expenses and repayment immediately.
  await older.press("Enter");
  const busy = page.getByText(/^Busy dinner /);
  await expect(busy).toHaveCount(26);
  await expect(page.getByText(/Partial history/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Load more in this period" })).toHaveCount(0);
  await expect(page.getByText("Past dinner")).toBeVisible();
  await expect(page.getByText("Past repayment")).toBeVisible();
  await expect(
    page.getByText("Loaded " + formatLoadedRange(loadedDateRange(now, 1))),
  ).toBeVisible();

  // Skip the empty period without another click.
  // Period 3 reveals the older entry.
  await older.click();
  await expect(
    page.getByText("Loaded " + formatLoadedRange(loadedDateRange(now, 3))),
  ).toBeVisible();
  await expect(page.getByText("Further back")).toBeVisible();

  // Navigating away to another tab and returning preserves all loaded older weeks.
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/home\/?$/);
  await page.goBack();
  await expect(
    page.getByText("Loaded " + formatLoadedRange(loadedDateRange(now, 3))),
  ).toBeVisible();
  await expect(page.getByText("Further back")).toBeVisible();
  await expect(busy).toHaveCount(26);

  await page.reload();
  await expect(page.getByText("Further back")).toBeVisible();
  await expect(busy).toHaveCount(26);

  // Applying a date range filter for a distant unloaded date automatically fetches it.
  const distantDate = localDaysAgo(now, 120);
  const distantDay = distantDate.getDate();
  await page.getByRole("button", { name: "Filter ledger" }).click();
  await page.getByRole("button", { name: "Filter date range" }).click();
  const picker = page.getByRole("dialog", { name: "Choose date range" });
  const targetMonth = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(distantDate);
  for (let i = 0; i < 6; i++) {
    const caption = await picker.getByText(targetMonth).count();
    if (caption > 0) break;
    await picker.getByRole("button", { name: /Previous month/i }).click();
  }
  const monthName = targetMonth.split(" ")[0]!;
  const dayButton = picker.getByRole("button", {
    name: new RegExp(`${monthName} ${distantDay}(st|nd|rd|th), ${distantDate.getFullYear()}`),
  });
  await dayButton.click();
  await picker.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Apply filters" }).click();

  await expect(page.getByText("Distant trip", { exact: true })).toBeVisible();
  await expect(page.getByText("Busy dinner 0")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("Distant trip", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Further back")).toBeVisible();

  // Empty search state shows a single clear message without duplicate "No entries" status text.
  await page.getByRole("button", { name: "Search ledger" }).click();
  await page.getByRole("searchbox", { name: /Search .*ledger/ }).fill("zzzz-no-match");
  await expect(page.getByText(/No matching entries for /)).toHaveCount(1);
  await expect(page.getByText(/^No entries for /)).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("Further back")).toBeVisible();

  await older.click();
  await expect(page.getByText("Distant trip", { exact: true })).toBeVisible();
  await expect(older).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Distant trip", { exact: true })).toBeVisible();
  await expect(older).toHaveCount(0);
  if (expense) {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.context().setOffline(true);
    await page.reload();
    await expect(page.getByText("Past dinner", { exact: true })).toBeVisible();
    await expect(page.getByText("Distant trip", { exact: true })).toBeVisible();
    await correctPastDinner(expense);
    await page.context().setOffline(false);
    await expect(page.getByText("Corrected dinner", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Past dinner", { exact: true })).toHaveCount(0);
    await correctPastDinner(expense, 3);
    await expect(page.getByText("Live correction", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Corrected dinner", { exact: true })).toHaveCount(0);
    const tab = await page.context().newPage();
    try {
      await tab.goto(page.url());
      await expect(tab.getByText("Live correction", { exact: true })).toBeVisible();
      await correctPastDinner(expense, 4);
      for (const open of [page, tab]) await expect(open.getByText(/Live correction/)).toHaveCount(0);
      await tab.getByRole("button", { name: "Filter ledger" }).click();
      await tab.getByText("Show deleted & undone records").click();
      await tab.getByRole("button", { name: "Apply filters" }).click();
      await expect(tab.getByText("Live correction [Deleted]")).toBeVisible();
      await correctPastDinner(expense, 5);
      for (const open of [page, tab]) {
        await expect(open.getByText("Live correction", { exact: true })).toBeVisible();
        await expect(open.getByText(/Live correction/)).toHaveCount(1);
      }
    } finally {
      await tab.close();
    }
    await verifyHistoryRecovery(page, expense.groupId!);
    await expect(busy).toHaveCount(26);
  }
}
