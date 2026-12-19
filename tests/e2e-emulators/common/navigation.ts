import type { Page } from "@playwright/test";

// Closing a dialog schedules history.go() after the dialog leaves the DOM.
export async function waitForOverlayDismissal(page: Page) {
  await page.waitForFunction(() => !history.state?.__bmOverlayId);
}
