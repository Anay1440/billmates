import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, updateDoc } from "firebase/firestore";
import { expect, test } from "@playwright/test";
import { getNotificationPath } from "../../functions/src/triggers/pushCopy";
import { waitForOverlayDismissal } from "./common/navigation";
import { registerAndOnboard } from "./common/verification";

test("notification links open details on startup and dismiss without reopening", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const username = "links_" + Date.now().toString(36);
  await registerAndOnboard(
    page,
    username + "@example.com",
    "Alex Test",
    username,
  );
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Notification trip");
  await page.getByRole("button", { name: "Add Priya & Dev" }).click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  const group = page.getByRole("region", { name: "Selected group details" });
  await expect(page.getByText("Refreshing saved data…")).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole("status").filter({ hasText: /^Offline/ })).toHaveCount(0, {
    timeout: 15_000,
  });
  await group.getByRole("button", { name: "Add expense" }).click();
  const sheet = page.getByRole("dialog", { name: "Add expense" });
  await sheet.getByLabel("Description").fill("Trip lunch");
  await sheet.getByLabel("Amount").fill("300");
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/createExpense") &&
      response.request().method() === "POST",
  );
  await sheet.getByRole("button", { name: "Save expense" }).click();
  const { expenseId, scopeId } = (await (await saved).json()).result.expense;
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);

  await page.goto(
    getNotificationPath({ kind: "expense", scopeId, relatedId: expenseId }),
  );
  const details = page.getByRole("dialog", { name: "Trip lunch" });
  await expect(details).toBeVisible();
  await page.waitForFunction(() => Boolean(history.state?.__bmOverlayId));
  await page.goBack();
  await expect(details).toBeHidden();
  await expect(page).toHaveURL("/app/groups/" + scopeId);

  await group.getByRole("button", { name: "Settle", exact: true }).click();
  const repayment = page.getByRole("dialog", { name: "Record settlement" });
  const customSettlement = repayment.getByRole("button", { name: /Custom settlement/i });
  if (await customSettlement.isVisible()) {
    await customSettlement.click();
  }
  await repayment.getByLabel("Amount").fill("100");
  // A snapshot from another session must not reset an in-progress repayment.
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates", firestore: { host: "127.0.0.1", port: 8080 },
  });
  try {
    await env.withSecurityRulesDisabled(async ctx => {
      await updateDoc(doc(ctx.firestore(), "groups", scopeId), { name: "Renamed trip" });
    });
    await expect(group.getByRole("heading", { name: "Renamed trip" })).toBeVisible();
    await expect(repayment.getByLabel("Amount")).toHaveValue("100");
  } finally {
    await env.cleanup();
  }
  const recorded = page.waitForResponse(
    (response) =>
      response.url().endsWith("/recordSettlement") &&
      response.request().method() === "POST",
  );
  await repayment
    .getByRole("button", { name: "Record settlement", exact: true })
    .click();
  const { settlementId } = (await (await recorded).json()).result.settlement;
  await expect(repayment).toBeHidden();
  await waitForOverlayDismissal(page);

  await page.goto(
    getNotificationPath({
      kind: "repayment",
      scopeId,
      relatedId: settlementId,
    }),
  );
  await page.getByRole("button", { name: "Close repayment details" }).click();
  await waitForOverlayDismissal(page);
  await expect(page).toHaveURL("/app/groups/" + scopeId);

  await page.goto(
    getNotificationPath({ kind: "comment", relatedId: expenseId }),
  );
  await expect(details).toBeVisible();
  await details.getByRole("button", { name: "Close expense details" }).click();
  await waitForOverlayDismissal(page);
  await expect(page).toHaveURL("/app/activity");
  await page.reload();
  await expect(page.getByRole("button", { name: /Trip lunch/ })).toBeVisible();
  await expect(details).toBeHidden();

  await page.goto(
    getNotificationPath({ kind: "expense_edited", scopeId, relatedId: expenseId }),
  );
  await expect(details).toBeVisible();
  await details.getByRole("button", { name: "Close expense details" }).click();
  await waitForOverlayDismissal(page);
  await expect(page).toHaveURL("/app/groups/" + scopeId);

  await expect(page.getByText("Refreshing saved data…")).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole("status").filter({ hasText: /^Offline/ })).toHaveCount(0, {
    timeout: 15_000,
  });
  await group.getByRole("button", { name: "Add expense" }).click();
  await sheet.getByLabel("Description").fill("Weekly wifi");
  await sheet.getByLabel("Amount").fill("600");
  await sheet.getByRole("button", { name: /Receipts & repeat/ }).click();
  await sheet.getByRole("switch").click();
  await sheet.getByRole("button", { name: "Done" }).click();
  const scheduled = page.waitForResponse(
    (response) =>
      response.url().endsWith("/createSchedule") &&
      response.request().method() === "POST",
  );
  await sheet.getByRole("button", { name: "Save expense" }).click();
  const { scheduleId } = (await (await scheduled).json()).result.schedule;
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);

  await page.goto(
    getNotificationPath({ kind: "recurring_created", scopeId, relatedId: scheduleId }),
  );
  const scheduleDialog = page.getByRole("dialog", { name: "Recurring expense details" });
  await expect(scheduleDialog).toBeVisible();
  await expect(scheduleDialog).toContainText("Weekly wifi");
  await page.waitForFunction(() => Boolean(history.state?.__bmOverlayId));
  await page.goBack();
  await expect(scheduleDialog).toBeHidden();
  await expect(page).toHaveURL("/app/groups/" + scopeId + "/settings/recurring");

  await page.goto(getNotificationPath({ kind: "friend_request" }));
  await expect(page.getByRole("button", { name: "Requests", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("installed Home does not auto-prompt or ask for permission when Web Push is unconfigured", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const win = window as Window & { __permissionRequests?: number };
    win.__permissionRequests = 0;
    const origMatchMedia = window.matchMedia?.bind(window);
    window.matchMedia = (query: string) => {
      if (query === "(display-mode: standalone)") {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent: () => false,
        } as MediaQueryList;
      }
      return origMatchMedia(query);
    };
    if ("Notification" in window) {
      Object.defineProperty(Notification, "permission", {
        configurable: true,
        get: () => "default",
      });
      Notification.requestPermission = async () => {
        win.__permissionRequests = (win.__permissionRequests ?? 0) + 1;
        return "default";
      };
    }
  });
  const username = "pushhome_" + Date.now().toString(36);
  await registerAndOnboard(page, username + "@example.com", "Push Test", username);
  await expect(page.getByRole("heading", { name: /Hi, Push Test/ })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Notifications" })).toHaveCount(0);
  const requests = await page.evaluate(
    () => (window as Window & { __permissionRequests?: number }).__permissionRequests ?? 0,
  );
  expect(requests).toBe(0);
});
