import { test, expect } from "@playwright/test";

test.describe("Phase 5 PWA manifest and service worker assets", () => {
  test("serves web app manifest and service worker in production build", async ({
    page,
    request,
  }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.ok()).toBe(true);
    const manifest = (await manifestRes.json()) as {
      name: string;
      short_name: string;
      icons: Array<{ src: string }>;
    };
    expect(manifest.name).toBe("BillMates");
    expect(manifest.icons.length).toBeGreaterThan(0);

    const swRes = await request.get("/sw.js");
    expect(swRes.ok()).toBe(true);
    const swText = await swRes.text();
    expect(swText.length).toBeGreaterThan(50);

    await page.goto("/");
    await expect(page.getByText(/offline expense drafts, automatic sync/i)).toBeVisible();
  });
});

test("a background push requests a generic notification with no open ledger", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Playwright exposes service workers in Chromium");
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const worker = context.serviceWorkers()[0]!;
  await page.goto("about:blank");
  const alerts = await worker.evaluate(async () => {
    const { registration } = globalThis as unknown as { registration: ServiceWorkerRegistration };
    const shown: { title: string; body?: string }[] = [];
    registration.showNotification = async (title, options) => {
      shown.push({ title, body: options?.body });
    };
    const pending: Promise<void>[] = [];
    for (const data of [null, { json: () => ({ notification: { body: "Private dinner" } }) }]) {
      dispatchEvent(
        Object.assign(new Event("push"), {
          data,
          waitUntil: (work: Promise<void>) => pending.push(work),
        }),
      );
    }
    await Promise.all(pending);
    return shown;
  });
  const generic = { title: "BillMates", body: "You have new activity in BillMates." };
  expect(alerts).toEqual([generic, generic]);
});
