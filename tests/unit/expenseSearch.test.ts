import { describe, expect, it } from "vitest";
import { matchesExpense } from "../../apps/web/src/utils/expenseSearch";

const meal = {
  description: "Team dinner",
  category: "Dining out",
  tags: ["weekend"],
  expenseDate: "2026-12-01",
  currency: "INR" as const,
  createdByName: "Morgan",
  participants: [
    { displayName: "Alex", personId: "a", paidMinor: 400 },
    { displayName: "Sam", personId: "s", paidMinor: 500 },
    { displayName: "Taylor", personId: "t", paidMinor: 0 },
  ],
};
const match = (text: string, category = "") =>
  matchesExpense(meal, text, category, (id) => id === "s");
describe("group expense search", () => {
  it("combines exact category with mixed-case words from multiple fields", () => {
    expect(match("  DINNER weekend   alex   ", "Dining out")).toBe(true);
    expect(match("dinner", "Dining")).toBe(false);
    expect(match("inr 2026-12")).toBe(true);
  });
  it("does not match the expense creator when they did not pay", () => {
    expect(match("morgan")).toBe(false);
  });
  it("finds every payer, including yourself, without treating shares as payments", () => {
    expect(match("sam you")).toBe(true);
    expect(match("taylor")).toBe(false);
    expect(match("")).toBe(true);
  });
});
