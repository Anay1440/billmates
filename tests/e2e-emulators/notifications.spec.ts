import { expect, test } from "@playwright/test";
import { getNotificationPath } from "../../functions/src/triggers/pushCopy";
import { waitForOverlayDismissal } from "./common/navigation";
import { registerAndOnboard } from "./common/verification";

test("notification links open details on startup and dismiss without reopening", async ({
  page,
}) => {
  test.setTimeout(60_000);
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
  await repayment.getByLabel("Amount").fill("100");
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
});
