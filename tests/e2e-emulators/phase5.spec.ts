import { test, expect } from "@playwright/test";

import { connectAssistant } from "./common/mcp";
import { waitForOverlayDismissal } from "./common/navigation";
import { registerAndOnboard } from "./common/verification";

// Minimal 1x1 PNG buffer for browser receipt upload testing.
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);

test("Phase 5 offline queue, dropped-response retry deduplication, schedules, comments, receipts and account deletion", async ({
  browser,
}, testInfo) => {
  test.setTimeout(60_000);
  const isPhone = testInfo.project.use.isMobile;
  const unique = `${testInfo.project.name}_${Date.now().toString(36)}`;
  const emailA = `p5a.${unique}@example.com`;
  const userA = `p5a_${unique}`;
  const emailB = `p5b.${unique}@example.com`;
  const userB = `p5b_${unique}`;

  const context = await browser.newContext({
    locale: "en-IN",
  });
  const page = await context.newPage();

  // 1. Register User A & create a group with a guest member.
  await registerAndOnboard(page, emailA, "Anay P5", userA);
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Offline Trip");
  await page.getByRole("button", { name: "Add Priya & Dev" }).click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Offline Trip/ }),
  ).toBeVisible();

  // Wait for the member snapshot before leaving the group and going offline.
  const group = page.getByRole("region", { name: "Selected group details" });
  await group.getByRole("button", { name: "Add expense" }).click();
  const sheet = page.getByRole("dialog", { name: "Add expense" });
  await sheet.getByRole("button", { name: /^Split/ }).click();
  await expect(
    sheet.getByRole("button", { name: "Priya", exact: true }),
  ).toBeVisible();
  await sheet.getByRole("button", { name: "Close add expense" }).click();
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);
  // Save a separate Activity snapshot before testing cleanup with a pending expense.
  await page.goto("/app/activity");
  await expect(page.getByRole("heading", { name: "No activity in this range" })).toBeVisible();
  // 2. Ensure service worker & Dexie snapshots are ready, then go offline and save an expense.
  await page.goto("/app/home");
  await expect(page.getByText("Overall balance")).toBeVisible();
  await page.evaluate(async () => {
    if ("serviceWorker" in navigator) {
      await navigator.serviceWorker.ready;
    }
  });
  if (
    !(await page.evaluate(() => Boolean(navigator.serviceWorker?.controller)))
  ) {
    await page.reload();
    await expect(page.getByText("Overall balance")).toBeVisible();
  }
  await context.setOffline(true);

  const addTrigger = isPhone
    ? page
        .getByRole("navigation", { name: "Mobile navigation" })
        .getByRole("button", { name: "Add expense" })
    : page
        .getByRole("complementary", { name: "Desktop sidebar" })
        .getByRole("button", { name: "Add expense" });
  await addTrigger.click();

  await page.getByLabel("Description").fill("Offline Ferry");
  await page.getByLabel("Amount").fill("300");
  await page.getByRole("button", { name: /Date & category/ }).click();
  await page.getByRole("button", { name: "Time", exact: true }).click();
  const timeDialog = page.getByRole("dialog", { name: "Choose time" });
  await timeDialog.getByRole("button", { name: "AM", exact: true }).click();
  await timeDialog.getByRole("button", { name: "6", exact: true }).click();
  await timeDialog.getByRole("button", { name: "35", exact: true }).click();
  await timeDialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save expense" }).click();

  await expect(page.getByText(/Pending sync/i).first()).toBeVisible();
  await expect(page.getByText("Offline Ferry", { exact: true })).toBeVisible();

  await page.goto("/app/settings?section=device&storage=1");
  await page.getByRole("button", { name: /Manage Activity/ }).click();
  await page.getByRole("button", { name: /Clear approximately/ }).click();
  await page.getByRole("button", { name: "Clear local history" }).click();
  await expect(page.getByText(/Cleared approximately/)).toBeVisible();
  await page.getByRole("link", { name: "View pending changes" }).click();
  await expect(page.getByText("Offline Ferry", { exact: true })).toBeVisible();

  // Simulate closing the browser after a worker claimed the draft.
  await page.evaluate(async () => {
    const request = indexedDB.open("billmates-offline-v1");
    await new Promise<void>((resolve, reject) => {
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("pendingExpenses", "readwrite");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
        const cursor = tx.objectStore("pendingExpenses").openCursor();
        cursor.onsuccess = () => {
          const draft = cursor.result;
          if (draft) draft.update({ ...draft.value, status: "syncing", nextRetryAtMs: 0 });
        };
      };
    });
  });
  // Reload while offline — Dexie draft and cached snapshot stay visible.
  await page.reload();
  await expect(page.getByText("Offline Ferry", { exact: true })).toBeVisible();
  await expect(page.getByText(/Pending sync/i).first()).toBeVisible();

  await expect(page.locator("svg.lucide-ship")).toBeVisible();

  // 3. Reconnect, simulate dropped response on the first createExpense call so client retries
  //    with the same retryKey, and confirm exactly one expense exists in Activity.
  let interceptedOnce = false;
  await page.route("**/createExpense", async (route) => {
    if (!interceptedOnce) {
      interceptedOnce = true;
      await route.fetch(); // Commit first, then lose the response.
      await route.abort("failed");
      return;
    }
    await route.continue();
  });

  await context.setOffline(false);
  const syncBtn = page.getByRole("button", { name: "Sync now" }).first();
  if (await syncBtn.isVisible().catch(() => false)) {
    await syncBtn.click();
  }

  // Wait for automatic retry / backoff sync to clear the pending queue.
  await expect(page.getByText(/Pending sync \(/i)).toHaveCount(0, {
    timeout: 20_000,
  });

  await page.goto("/app/activity");
  await expect(page.getByText("Offline Ferry", { exact: true })).toHaveCount(1);

  await expect(
    page.getByRole("button", { name: /Offline Ferry/ }).locator("time"),
  ).toContainText("06:35");
  // 4. Open ExpenseDetailModal -> post a comment, then attach a PNG receipt while editing.
  await page.getByRole("button", { name: /Offline Ferry/ }).click();
  await page.getByRole("button", { name: /Discussion/ }).click();
  await page.getByLabel("Add a comment").fill("Paid at the pier");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByText("Paid at the pier")).toBeVisible();
  await page.getByRole("button", { name: "Back to expense details" }).click();

  await page.getByRole("button", { name: /Receipts/ }).click();
  await expect(page.getByText("Add receipt")).toHaveCount(0);
  await page.getByRole("button", { name: "Back to expense details" }).click();

  await page.getByRole("button", { name: "Edit expense" }).click();
  await page.getByRole("button", { name: /Receipts/ }).click();
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: "ferry-ticket.png",
    mimeType: "image/png",
    buffer: VALID_PNG_BYTES,
  });
  await expect(page.getByText("ferry-ticket.png")).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();

  // Re-open view modal and verify icon-only receipt controls with no Add button.
  await page.getByRole("button", { name: /Offline Ferry/ }).click();
  await page.getByRole("button", { name: /Receipts/ }).click();
  await expect(page.getByText("ferry-ticket.png")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByText("Add receipt")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Open ferry-ticket.png" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Delete ferry-ticket.png" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Open ferry-ticket.png" })).toHaveText("");
  await expect(page.getByRole("button", { name: "Delete ferry-ticket.png" })).toHaveText("");
  await page.getByRole("button", { name: "Back to expense details" }).click();

  // Re-open edit sheet and verify previously uploaded receipts are listed above the file input.
  await page.getByRole("button", { name: "Edit expense" }).click();
  await page.getByRole("button", { name: /Receipts/ }).click();
  await expect(page.getByText("ferry-ticket.png")).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    page.getByRole("button", { name: "Open ferry-ticket.png" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Delete ferry-ticket.png" }),
  ).toBeVisible();
  await expect(page.locator('input[type="file"]')).toBeVisible();
  await page.getByRole("button", { name: "Close add expense" }).click();

  await page.getByRole("button", { name: "Close expense details" }).click();

  // 5. Create a recurring expense in the repeat panel, then manage it from group settings.
  await addTrigger.click();
  await page.getByLabel("Description").fill("Weekly Chai");
  await page.getByLabel("Amount").fill("150");
  await page.getByRole("button", { name: /Receipts & repeat/ }).click();
  await page.getByRole("switch").click();
  await page.getByLabel("Frequency").click();
  await page.getByRole("option", { name: /^Weekly/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(sheet).toBeHidden();
  await waitForOverlayDismissal(page);

  await page.goto("/app/groups");
  await page.getByRole("link", { name: /Offline Trip/ }).click();
  await expect(page.getByRole("region", { name: "Recurring schedules" })).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("link", { name: /Recurring expenses/ }).click();
  const recurringSection = page.getByRole("region", { name: "Recurring schedules" });
  await expect(recurringSection.getByText("Weekly Chai").first()).toBeVisible();
  await expect(recurringSection.getByText("Weekly", { exact: true })).toBeVisible();
  await expect(recurringSection.getByText("active", { exact: true })).toHaveCount(0);
  await expect(recurringSection.locator("svg.lucide-coffee").first()).toBeVisible();
  // Click card to view details, then Edit to pause via switch
  await recurringSection.getByRole("button", { name: /Weekly Chai/ }).click();
  const detailDialog = page.getByRole("dialog", { name: "Recurring expense details" });
  await expect(detailDialog).toBeVisible();
  await expect(detailDialog.getByText(/Posted/)).toBeVisible();
  await detailDialog.getByRole("button", { name: "Edit expense", exact: true }).click();
  const editSheet = page.getByRole("dialog", { name: "Edit recurring expense" });
  await expect(editSheet).toBeVisible();
  await expect(editSheet.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  await editSheet.getByRole("switch", { name: "Pause recurring expense" }).click();
  await editSheet.getByRole("button", { name: "Save changes" }).click();
  await expect(recurringSection.getByText("Paused", { exact: true })).toBeVisible();
  // Edit description and save
  await recurringSection.getByRole("button", { name: /Weekly Chai/ }).click();
  await detailDialog.getByRole("button", { name: "Edit expense", exact: true }).click();
  await expect(editSheet.getByRole("switch", { name: "Pause recurring expense" })).toBeChecked();
  await editSheet.getByLabel("Description").fill("Weekly Masala Chai");
  const payer = editSheet.getByRole("button", { name: /^Paid by/ });
  await payer.click();
  await page.getByRole("button", { name: "Priya", exact: true }).click();
  await expect(payer).toContainText("Priya");
  await editSheet.getByRole("button", { name: /^Split/ }).click();
  const priya = editSheet.getByRole("button", { name: "Priya", exact: true });
  await expect(priya).toBeEnabled();
  await editSheet.getByRole("button", { name: "You", exact: true }).click();
  await editSheet.getByRole("button", { name: "Dev", exact: true }).click();
  await expect(editSheet.getByRole("button", { name: "Priya", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(editSheet.getByRole("button", { name: "You", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await editSheet.getByRole("button", { name: "Done" }).click();
  await editSheet.getByRole("button", { name: "Save changes" }).click();
  await expect(recurringSection.getByText("Weekly Masala Chai").first()).toBeVisible();

  // Re-open and confirm single-participant equal split persisted (not reset to all members)
  await recurringSection.getByRole("button", { name: /Weekly Masala Chai/ }).click();
  await detailDialog.getByRole("button", { name: "Edit expense", exact: true }).click();
  await editSheet.getByRole("button", { name: /^Split/ }).click();
  await expect(editSheet.getByRole("button", { name: "Equal", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(editSheet.getByRole("button", { name: "Priya", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(editSheet.getByRole("button", { name: "You", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(editSheet.getByRole("button", { name: "Dev", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // Switch to Exact split for only Priya and verify it persists on re-open
  await editSheet.getByRole("button", { name: "Exact", exact: true }).click();
  await expect(priya).toHaveCount(0);
  await editSheet.getByLabel("Exact share for Priya").fill("150");
  await editSheet.getByRole("button", { name: "Done" }).click();
  await editSheet.getByRole("button", { name: "Save changes" }).click();

  await recurringSection.getByRole("button", { name: /Weekly Masala Chai/ }).click();
  await detailDialog.getByRole("button", { name: "Edit expense", exact: true }).click();
  await editSheet.getByRole("button", { name: /^Split/ }).click();
  await expect(editSheet.getByRole("button", { name: "Exact", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(editSheet.getByLabel("Exact share for You")).toHaveValue("");
  await expect(editSheet.getByLabel("Exact share for Dev")).toHaveValue("");
  await expect(editSheet.getByLabel("Exact share for Priya")).toHaveValue("150");
  await editSheet.getByRole("button", { name: "Close add expense" }).click();
  // Cancel returns to the selected schedule, ready for deletion.
  await expect(detailDialog).toBeVisible();
  await detailDialog.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog", { name: /Delete "Weekly Masala Chai"/ }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(recurringSection.getByText("Weekly Masala Chai")).toHaveCount(0);
  await expect(recurringSection.getByText(/No recurring expenses yet/)).toBeVisible();

  // 6. Queue an offline draft as User A, switch to User B, verify isolation, then delete User B.
  await context.setOffline(true);
  await addTrigger.click();
  await page.getByLabel("Description").fill("User A Private Draft");
  await page.getByLabel("Amount").fill("99");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(
    page.getByText("User A Private Draft", { exact: true }),
  ).toBeVisible();

  // Use in-app navigation while offline to avoid a full network navigation.
  await page.locator('a[href="/app/settings"]:visible').click();
  await page.getByRole("link", { name: /^Account/ }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Unsynced offline expenses")).toBeVisible();
  await page
    .getByRole("button", { name: "Discard offline drafts & sign out" })
    .click();
  await expect(page).toHaveURL(/\/$/);

  await context.setOffline(false);
  await registerAndOnboard(page, emailB, "User B", userB);
  await expect(page.getByText("User A Private Draft")).toHaveCount(0);

  await page.goto("/app/settings?section=device");
  await expect(page.getByText(/BillMates v\d+\.\d+\.\d+ \(Build/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Check for updates" })).toBeVisible();
  await page.getByRole("button", { name: "Enable Web Push" }).click();
  await expect(page.getByText(/Web Push is not configured/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Enable Web Push" })).toBeEnabled();

  // Delete User B account in Settings.
  await page.goto("/app/settings");
  await page.getByRole("link", { name: /^Account/ }).click();
  await page
    .getByRole("button", { name: "Delete account", exact: true })
    .click();
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page
    .getByRole("button", { name: "Permanently delete account" })
    .click();
  await expect(page).toHaveURL(/\/$/);

  await context.close();
});

test("signed-in receipt upload works when MCP omits the file size", async ({ page }, testInfo) => {
  const unique = testInfo.project.name + Date.now().toString(36);
  await registerAndOnboard(page, "receipt." + unique + "@example.com", "Receipt Tester", "rcpt_" + unique);
  const accessToken = await connectAssistant(page);
  const receiptResponse = await page.request.post("/mcp", {
    headers: {
      Authorization: "Bearer " + accessToken,
      Accept: "application/json, text/event-stream",
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "create_expense",
        arguments: {
          scopeType: "personal",
          amountMinor: 100,
          description: "Receipt fallback",
          currency: "INR",
          attachments: [
            { fileName: "sample.pdf", contentType: "application/pdf" },
          ],
        },
      },
    },
  });
  const { result } = await receiptResponse.json();
  const upload = new URL(
    result.structuredContent.pendingUploadLinks[0].uploadUrl,
  );
  await page.goto(upload.pathname + upload.search);
  await page.getByLabel(/Select receipt/).setInputFiles({
    name: "sample.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF"),
  });
  await page.getByRole("button", { name: "Upload receipt" }).press("Enter");
  await expect(page.getByText("Receipt uploaded and verified.")).toBeVisible();
});
