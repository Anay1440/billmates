import { expect, test } from "@playwright/test";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, writeBatch } from "firebase/firestore";
import {
  formatLoadedRange,
  loadedDateRange,
  twoWeekWindow,
} from "../../apps/web/src/common/dateWindow";
import { registerAndOnboard } from "./common/verification";

test("Activity loads two weeks at a time, drains ties, and keeps older rows through live inserts and offline reload", async ({
  page,
}) => {
  test.setTimeout(90000);
  const name = "pages" + Date.now().toString(36);
  const profile = page.waitForResponse(
    (r) =>
      r.url().endsWith("/completeOnboarding") &&
      r.request().method() === "POST",
  );
  await registerAndOnboard(page, name + "@example.com", "Sam Test", name);
  const uid: string = (await (await profile).json()).result.uid;
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates",
    firestore: { host: "127.0.0.1", port: 8080 },
  });
  const now = new Date();
  const win0 = twoWeekWindow(now, 0);
  const win1 = twoWeekWindow(now, 1);
  const win2 = twoWeekWindow(now, 2);

  async function seed(live: boolean) {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const batch = writeBatch(db);
      const base = {
        authorizedUids: [uid],
        createdBy: uid,
        createdByName: "Sam Test",
        sourceChannel: "web",
        sourceLabel: "Web",
        status: "active",
        currency: "INR",
        groupId: null,
        groupName: null,
      };
      const addExpense = (id: string, description: string, createdAt: string) => {
        batch.set(doc(db, "expenses", id), {
          ...base,
          expenseId: id,
          scopeType: "personal",
          scopeId: "personal_" + uid,
          description,
          totalMinor: 100,
          splitMethod: "equal",
          version: 1,
          participants: [
            {
              personId: uid,
              displayName: "Sam Test",
              paidMinor: 100,
              shareMinor: 100,
            },
          ],
          participantIds: [uid],
          expenseDate: createdAt,
          createdAt,
          updatedAt: createdAt,
        });
      };

      if (live) {
        addExpense(
          uid + "_exp_live",
          "Live coffee",
          new Date(Date.parse(win0.since) + 12 * 3600_000).toISOString(),
        );
      } else {
        // 26 same-time expenses in the current 2 weeks (> page size 25)
        const tieTime = new Date(Date.parse(win0.since) + 3600_000).toISOString();
        for (let i = 1; i <= 26; i++) {
          addExpense(
            uid + "_exp_" + String(i).padStart(2, "0"),
            "Coffee " + i,
            tieTime,
          );
        }
        // 1 repayment in the previous 2 weeks
        const prevTime = new Date(Date.parse(win1.since) + 3600_000).toISOString();
        batch.set(doc(db, "settlements", uid + "_set_prev"), {
          ...base,
          settlementId: uid + "_set_prev",
          scopeType: "standalone",
          scopeId: "pair_" + uid,
          fromPersonId: uid,
          fromName: "Sam Test",
          toPersonId: "other",
          toName: "Alex",
          amountMinor: 100,
          note: "Transfer prev",
          settlementDate: prevTime,
          createdAt: prevTime,
          updatedAt: prevTime,
        });
        // 1 import summary two periods back
        const olderTime = new Date(Date.parse(win2.since) + 3600_000).toISOString();
        batch.set(doc(db, "importActivity", uid + "_job_old"), {
          importId: uid + "_job_old",
          authorizedUids: [uid],
          ownerUid: uid,
          groupId: "trip",
          format: "splitwise_csv",
          status: "completed",
          nextIndex: 1,
          importedCount: 1,
          replayedCount: 0,
          heldCount: 0,
          invalidCount: 0,
          skippedCount: 0,
          createdAt: olderTime,
          updatedAt: olderTime,
        });
      }
      await batch.commit();
    });
  }

  try {
    await seed(false);
    await page.goto("/app/activity");
    const older = page.getByRole("button", {
      name: "Load older",
      exact: true,
    });
    const rows = page.getByRole("main").getByRole("listitem");

    // Current 2-week window drains all 26 tied expenses automatically.
    await expect(rows).toHaveCount(26);
    await expect(
      page.getByText("Loaded " + formatLoadedRange(loadedDateRange(now, 0))),
    ).toBeVisible();
    await expect(page.getByText("Transfer prev")).toHaveCount(0);

    // Load older reveals the repayment and updates the displayed range.
    await older.press("Enter");
    await expect(rows).toHaveCount(27);
    await expect(page.getByText(/Transfer prev/)).toBeVisible();
    await expect(
      page.getByText("Loaded " + formatLoadedRange(loadedDateRange(now, 1))),
    ).toBeVisible();

    // Filter switching works immediately across the loaded weeks.
    await page.getByRole("button", { name: "Repayments", exact: true }).click();
    await expect(rows).toHaveCount(1);
    await page.getByRole("button", { name: "Personal", exact: true }).click();
    await expect(rows).toHaveCount(26);
    await page.getByRole("button", { name: "All", exact: true }).click();
    await expect(rows).toHaveCount(27);

    // Load one more 2-week slice to reach the import summary.
    await older.click();
    await expect(rows).toHaveCount(28);
    await expect(rows.last()).toContainText("Imported · 1 record");
    await expect(
      page.getByText("Loaded " + formatLoadedRange(loadedDateRange(now, 2))),
    ).toBeVisible();

    // Live insert in window 0 retains all previously loaded older rows.
    await seed(true);
    await expect(rows.first()).toContainText("Live coffee");
    await expect(rows).toHaveCount(29);
    await expect(page.getByText("Coffee 1", { exact: true })).toHaveCount(1);

    // Edit an entry and verify reload + offline reload preserve it.
    await page.getByText("Coffee 1", { exact: true }).click();
    await page.getByRole("button", { name: "Edit expense" }).click();
    await page.getByLabel("Description").fill("Edited coffee");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByText("Edited coffee", { exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(rows).toHaveCount(29);
    await expect(
      page.getByText("Edited coffee", { exact: true }),
    ).toBeVisible();

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.context().setOffline(true);
    await page.reload();
    await expect(rows).toHaveCount(29);
    await expect(
      page.getByText("Edited coffee", { exact: true }),
    ).toBeVisible();
  } finally {
    await page.context().setOffline(false);
    await env.cleanup();
  }
});
