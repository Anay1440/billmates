import { expect, type Page } from "@playwright/test";

export async function verifyHistoryRecovery(page: Page, groupId: string) {
  // Age a real persisted checkpoint. Do not touch pending drafts.
  await expect.poll(() => page.evaluate(async gid => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("billmates-offline-v1");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction("histories", "readwrite");
        const histories = tx.objectStore("histories");
        const request = histories.getAll();
        let updated = false;
        request.onsuccess = () => {
          for (const meta of request.result) {
            if (!meta.key.includes(gid) || !meta.token) continue;
            histories.put({ ...meta, cursor: { seconds: 0, nanos: 0 } });
            updated = true;
          }
        };
        tx.oncomplete = () => resolve(updated);
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }, groupId)).toBe(true);
  const reset = page.waitForResponse(r => r.request().method() === "POST" &&
    r.url().endsWith("/syncLedgerHistory") && r.request().postDataJSON().data.groupId === groupId);
  await page.reload();
  expect((await (await reset).json()).result.reset).toBe(true);
  await expect(page.getByText("Checking for changes…")).toBeHidden();
  await expect(page.getByText("Distant trip", { exact: true })).toBeVisible();

  // Simulate a full disk only for the metadata commit in this page.
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "histories") throw new DOMException("Full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await page.reload();
  await expect(page.getByText(/Couldn’t save history/)).toBeVisible();
  await expect(page.getByText("Live correction", { exact: true })).toBeVisible();
}
