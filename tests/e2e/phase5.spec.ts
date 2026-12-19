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
      icons: Array<{ src: string; sizes?: string; purpose?: string }>;
    };
    expect(manifest.name).toBe("BillMates");
    expect(manifest.icons.length).toBeGreaterThan(0);
    expect(manifest.icons).toContainEqual({
      src: "/badge-96.png",
      sizes: "96x96",
      type: "image/png",
      purpose: "monochrome",
    });
    const badgeRes = await request.get("/badge-96.png");
    expect(badgeRes.ok()).toBe(true);

    const swRes = await request.get("/sw.js");
    expect(swRes.ok()).toBe(true);
    const swText = await swRes.text();
    expect(swText.length).toBeGreaterThan(50);

    await page.goto("/");
    await expect(page.getByText(/offline expense drafts, automatic sync/i)).toBeVisible();
  });
});

test("a background push shows notification details without duplicating the app name", async ({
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
    const shown: { title: string; body?: string; badge?: string }[] = [];
    registration.showNotification = async (title, options) => {
      shown.push({ title, body: options?.body, badge: options?.badge });
    };
    const pending: Promise<void>[] = [];
    const payloads = [
      null,
      {
        json: () => ({
          data: { kind: "expense" },
          notification: {
            title: "New expense added",
            body: 'Anay added "Private dinner" (₹1,200.00) in Trip.',
          },
        }),
      },
      { json: () => ({ data: { kind: "expense" } }) },
      {
        json: () => ({
          data: { kind: "comment" },
          notification: {
            title: "New comment on Private dinner",
            body: "Priya: Paid the tip too",
          },
        }),
      },
      { json: () => ({ data: { kind: "repayment" } }) },
      { json: () => ({ data: { kind: "toString" } }) },
    ];
    for (const data of payloads) {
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
  const fallback = { title: "New activity", body: "Open to view what changed." };
  expect(alerts.map(({ title, body }) => ({ title, body }))).toEqual([
    fallback,
    {
      title: "New expense added",
      body: 'Anay added "Private dinner" (₹1,200.00) in Trip.',
    },
    { title: "New expense added", body: "Open to view the expense details." },
    { title: "New comment on Private dinner", body: "Priya: Paid the tip too" },
    { title: "Repayment recorded", body: "Open to view the repayment details." },
    fallback,
  ]);
  for (const alert of alerts) {
    expect(alert.badge).toBe("/badge-96.png");
    expect(alert.title.toLowerCase()).not.toContain("billmates");
    expect(alert.body?.toLowerCase() ?? "").not.toContain("billmates");
  }
});
