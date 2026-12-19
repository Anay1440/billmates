import { test, expect } from "@playwright/test";
test("quick split is local and accessible by keyboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Split the bill.",
  );
  const output = page.locator("output");
  await expect(output).toContainText("₹300.00");
  await expect(page.getByLabel("Bill total")).toBeVisible();
  const amountFontSize = await page
    .getByLabel("Bill total")
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(amountFontSize).toBeGreaterThanOrEqual(30);
  await page.getByLabel("Bill total").fill("1");
  await expect(output).toContainText("₹0.34");
  await expect(output).toContainText("₹0.33");
  await page.getByRole("button", { name: "Add person" }).press("Enter");
  await expect(output).toContainText("₹0.25");
  await page.getByLabel("Bill total").fill("-4");
  await expect(output).toContainText("Enter");
  await page.getByLabel("Reset split").click();
  await expect(output).toContainText("₹300.00");
  await page.getByLabel("Toggle dark mode").click();
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
});
