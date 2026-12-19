import { describe, expect, it } from "vitest";
import { getExpenseIcon } from "../../apps/web/src/common/ExpenseIcon";

describe("expense icons", () => {
  it.each([
    "Home Wi-Fi",
    "WI‑FI renewal",
    "Wi Fi",
    "wifi",
    "Internet (Dec)",
    "Airtel broadband",
    "JioFiber recharge",
  ])("recognizes %s as connectivity", (description) => {
    expect(getExpenseIcon(description).displayName).toBe("Wifi");
  });
  it("uses a specific description first, then category, then a receipt", () => {
    expect(getExpenseIcon("Café with friends", "Travel").displayName).toBe(
      "Coffee",
    );
    expect(getExpenseIcon("December", "Groceries").displayName).toBe(
      "ShoppingCart",
    );
    expect(getExpenseIcon("December", "Travel").displayName).toBe("Luggage");
    expect(getExpenseIcon("").displayName).toBe("ReceiptText");
  });
  it("does not match fragments inside unrelated words", () => {
    for (const description of [
      "team meeting",
      "carpet",
      "educational",
      "hotelier",
      "internetting",
    ])
      expect(getExpenseIcon(description).displayName).toBe("ReceiptText");
  });
});
