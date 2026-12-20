import { expect, type Locator } from "@playwright/test";

export async function checkAmount(row: Locator, amount: string, tone: "positive" | "negative") {
  const value = row.getByText(amount, { exact: true });
  await expect(value).toBeVisible();
  const colors = await value.evaluate((el, token) => {
    const style = getComputedStyle(el);
    const probe = document.createElement("span");
    probe.style.color = "var(--bm-" + token + ")";
    el.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return {
      connected: el.isConnected,
      amount: style.color,
      label: getComputedStyle(el.parentElement!).color,
      expected,
    };
  }, tone);
  expect(colors.connected).toBe(true);
  expect(colors.amount).not.toBe("");
  expect(colors.amount).toBe(colors.expected);
  expect(colors.label).not.toBe(colors.amount);
}
