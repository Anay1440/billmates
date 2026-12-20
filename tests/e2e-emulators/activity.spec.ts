import { expect, test } from "@playwright/test";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, writeBatch } from "firebase/firestore";
import { registerAndOnboard } from "./common/verification";

test("Activity pages mixed history and keeps older rows through a live insert and reload", async ({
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
      // All expenses share a timestamp so only the document ID splits their pages.
      const time = (minute: number) =>
        new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
      for (let i = live ? 13 : 1; i <= (live ? 13 : 12); i++) {
        const expenseId = uid + "_exp_" + String(i).padStart(2, "0");
        const createdAt = time(live ? 40 : 20);
        batch.set(doc(db, "expenses", expenseId), {
          ...base,
          expenseId,
          scopeType: "personal",
          scopeId: "personal_" + uid,
          description: "Coffee " + i,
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
      }
      if (!live)
        for (let i = 1; i <= 6; i++) {
          const settlementId = uid + "_set_" + i;
          const createdAt = time(i + 25);
          batch.set(doc(db, "settlements", settlementId), {
            ...base,
            settlementId,
            scopeType: "standalone",
            scopeId: "pair_" + uid,
            fromPersonId: uid,
            fromName: "Sam Test",
            toPersonId: "other",
            toName: "Alex",
            amountMinor: 100,
            note: "Transfer " + i,
            settlementDate: createdAt,
            createdAt,
            updatedAt: createdAt,
          });
          const importId = uid + "_job_" + i;
          batch.set(doc(db, "importActivity", importId), {
            importId,
            authorizedUids: [uid],
            ownerUid: uid,
            groupId: "trip",
            format: "splitwise_csv",
            status: "completed",
            nextIndex: i,
            importedCount: i,
            replayedCount: 0,
            heldCount: 0,
            invalidCount: 0,
            skippedCount: 0,
            createdAt: time(i),
            updatedAt: time(i),
          });
        }
      await batch.commit();
    });
  }
  try {
    await seed(false);
    await page.goto("/app/activity");
    const older = page.getByRole("button", { name: "Load older", exact: true });
    const rows = page.getByRole("main").getByRole("listitem");
    await expect(rows).toHaveCount(5);
    await expect(rows.first()).toContainText("Transfer 6");
    await older.press("Enter");
    await expect(rows).toHaveCount(16);
    await expect(rows.nth(6)).toContainText("Coffee 12");
    await page.getByRole("button", { name: "Personal", exact: true }).click();
    await expect(rows).toHaveCount(10);
    await older.click();
    await expect(rows).toHaveCount(12);
    await expect(older).toHaveCount(0);
    await page.getByRole("button", { name: "All", exact: true }).click();
    await expect(rows).toHaveCount(23);
    await older.click();
    await expect(rows).toHaveCount(24);
    await expect(rows.last()).toContainText("Imported · 1 record");
    await seed(true);
    await expect(rows.first()).toContainText("Coffee 13");
    await expect(rows).toHaveCount(25);
    await expect(page.getByText("Coffee 1", { exact: true })).toHaveCount(1);
    await page.getByText("Coffee 1", { exact: true }).click();
    await page.getByRole("button", { name: "Edit expense" }).click();
    await page.getByLabel("Description").fill("Edited coffee");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByText("Edited coffee", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(rows).toHaveCount(25);
    await expect(older).toHaveCount(0);
    await expect(
      page.getByText("Edited coffee", { exact: true }),
    ).toBeVisible();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.context().setOffline(true);
    await page.reload();
    await expect(rows).toHaveCount(25);
    await expect(
      page.getByText("Edited coffee", { exact: true }),
    ).toBeVisible();
  } finally {
    await page.context().setOffline(false);
    await env.cleanup();
  }
});
