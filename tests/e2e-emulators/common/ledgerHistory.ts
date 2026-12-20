import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { expect, type Page, type Response } from "@playwright/test";
import { doc, writeBatch } from "firebase/firestore";
import type { ExpenseRecord } from "../../../packages/schemas/src";

export function savedExpense(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/createExpense"),
  );
}

export async function seedOldHistory(response: Response) {
  const expense: ExpenseRecord = (await response.json()).result.expense;
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates",
    firestore: { host: "127.0.0.1", port: 8080 },
  });
  const daysAgo = (n: number) =>
    new Date(Date.now() - n * 86400000).toISOString();
  const expenseId = expense.expenseId + "_past";
  const settlementId = expense.expenseId + "_paid";
  try {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const batch = writeBatch(db);
      batch.set(doc(db, "expenses", expenseId), {
        ...expense,
        expenseId,
        description: "Past dinner",
        expenseDate: daysAgo(100),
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
        settlementDate: daysAgo(101),
      });
      const busyDate = daysAgo(75);
      for (let i = 0; i < 27; i++) {
        const id = expenseId + "_" + i;
        batch.set(doc(db, "expenses", id), {
          ...expense,
          expenseId: id,
          description: i === 26 ? "Further back" : "Busy dinner " + i,
          expenseDate: i === 26 ? daysAgo(220) : busyDate,
        });
      }
      await batch.commit();
    });
  } finally {
    await env.cleanup();
  }
}

export async function checkOlderHistory(page: Page) {
  const older = page.getByRole("button", {
    name: "Load previous 2 months",
    exact: true,
  });
  await expect(older).toBeEnabled();
  await expect(page.getByText("Past dinner")).toHaveCount(0);
  await expect(page.getByText("Past repayment")).toHaveCount(0);
  await older.press("Enter");
  const busy = page.getByText(/^Busy dinner /);
  await expect(busy).toHaveCount(25);
  await expect(page.getByText(/Partial history for/)).toBeVisible();
  await expect(page.getByText("Past dinner")).toHaveCount(0);
  await expect(page.getByText("Past repayment")).toHaveCount(0);
  await page.getByRole("button", { name: "Load more in this period" }).click();
  await expect(busy).toHaveCount(26);
  await expect(page.getByText("Past dinner")).toBeVisible();
  await expect(page.getByText("Past repayment")).toBeVisible();
  await older.click();
  await expect(page.getByText(/No entries for/)).toBeVisible();
  await expect(page.getByText("Further back")).toHaveCount(0);
  await older.click();
  await expect(page.getByText("Further back")).toBeVisible();
}
