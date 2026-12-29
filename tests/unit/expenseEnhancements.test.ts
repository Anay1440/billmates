import { expect, it } from "vitest";
import { calculateExpenseMinor, adjustmentMinor, lineTotalMinor } from "../../packages/core/src/index";
import { scaleAmounts } from "../../apps/web/src/utils/expenseInputs";
import { suggestExpenseCategory } from "../../apps/web/src/common/ExpenseIcon";

it("rounds expressions only once at the currency boundary", () => {
  expect(calculateExpenseMinor("850 + 120 + 65", "INR")).toBe(103500);
  expect(calculateExpenseMinor("1÷3×3", "INR")).toBe(100);
  expect(calculateExpenseMinor("2+(7−2)*3/2", "JPY")).toBe(10);
  expect(calculateExpenseMinor("0.01/2", "INR")).toBe(1);
  for (const input of ["", "2-3", "3/0", "3x5", "1 2", "(1", "1.005", "2**3", "1".repeat(129)])
    expect(calculateExpenseMinor(input, "INR")).toBeNull();
});

it("scales all shares and reconciles rounding without changing exclusions", () => {
  const ids = ["a", "b", "c"];
  const values = { a: "1", b: "3", c: "0" };
  expect(scaleAmounts(ids, values, 901, "INR")).toEqual({ a: "2.25", b: "6.76", c: "0" });
  expect(scaleAmounts(ids, values, 400, "INR")).toBeNull();
});

it("calculates quantities and percentage charges against the subtotal", () => {
  expect(lineTotalMinor("20.55", "3", "INR")).toBe(6165);
  expect(lineTotalMinor("20", "1.5", "INR")).toBeNull();
  expect(adjustmentMinor("12.5%", 6165, "INR")).toBe(771);
  expect(adjustmentMinor("101%", 6165, "INR")).toBeNull();
});
it("suggests categories from descriptions", () => {
  expect(suggestExpenseCategory("Pizza")).toBe("Food & Dining");
  expect(suggestExpenseCategory("xyz")).toBe("General");
});
