import { describe, expect, it } from "vitest";
import { isExpensePayer, validateExpenseSplit } from "../../apps/web/src/utils/expenseSplit";

type Draft = Parameters<typeof validateExpenseSplit>[0];
function preview(changes: Partial<Draft> = {}) {
  return validateExpenseSplit({
    currency: "INR",
    amount: "10",
    scopeType: "group",
    accountUid: "a",
    people: ["a", "b", "c"],
    selected: ["a", "b"],
    splitMethod: "exact",
    payerId: "a",
    multiPayer: false,
    contributionsInput: {},
    exactInput: { a: "5.01", b: "4.99" },
    percentInput: {},
    weightInput: {},
    items: [],
    discountInput: "",
    taxInput: "",
    tipInput: "",
    ...changes,
  });
}

describe("split participant controls", () => {
  it("locks the current payer and ignores inactive payment fields", () => {
    const draft = {
      currency: "INR" as const,
      payerId: "a",
      multiPayer: false,
      contributionsInput: { a: "0", b: "0.01", c: " 12 " },
    };
    expect(isExpensePayer(draft, "a")).toBe(true);
    expect(isExpensePayer(draft, "b")).toBe(false);
    draft.multiPayer = true;
    expect(isExpensePayer(draft, "a")).toBe(false);
    expect(isExpensePayer(draft, "b")).toBe(true);
    expect(isExpensePayer(draft, "c")).toBe(true);
    expect(isExpensePayer(draft, "d")).toBe(false);
  });
});

describe("expense draft validation", () => {
  it("uses the validated minor units in the submitted split", () => {
    const result = preview({
      exactInput: { a: "5.01", b: "4.99", c: "12.00" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.exactShares).toEqual(result.shares);
    expect(result.shares.map((s) => s.shareMinor)).toEqual([501, 499]);
    expect(preview({ exactInput: { a: "10", b: "0" } }).ok).toBe(true);
  });
  it("revalidates underpayment, overpayment and changes to the total", () => {
    expect(preview({ amount: "10.01" })).toMatchObject({
      ok: false,
      message: expect.stringContaining("₹0.01 remaining"),
    });
    expect(preview({ amount: "9.99" })).toMatchObject({
      ok: false,
      message: expect.stringContaining("₹0.01 over"),
    });
    expect(preview({ currency: "JPY" }).ok).toBe(false);
    expect(preview({ exactInput: { a: "-1", b: "11" } }).ok).toBe(false);
    expect(preview({ exactInput: { a: "10", b: "0.001" } }).ok).toBe(false);
  });
  it("requires independent contributions, with empty payments treated as zero", () => {
    const paid = {
      multiPayer: true,
      contributionsInput: { a: "6", b: "4", c: "" },
    };
    expect(preview(paid).ok).toBe(true);
    expect(preview({ ...paid, selected: ["a"] }).ok).toBe(false);
    expect(
      preview({ multiPayer: true, contributionsInput: { a: "9.99" } }),
    ).toMatchObject({
      ok: false,
      message: expect.stringContaining("Payments"),
    });
    expect(
      preview({ multiPayer: true, contributionsInput: { a: "11", b: "-1" } })
        .ok,
    ).toBe(false);
  });
  it("rejects invalid percentages, weights and missing people", () => {
    expect(
      preview({
        splitMethod: "percentage",
        percentInput: { a: "50", b: "49.99999" },
      }).ok,
    ).toBe(false);
    expect(
      preview({
        splitMethod: "percentage",
        percentInput: { a: "33.3333", b: "66.6667" },
      }).ok,
    ).toBe(true);
    expect(
      preview({ splitMethod: "shares", weightInput: { a: "0", b: "0" } }).ok,
    ).toBe(false);
    expect(preview({ splitMethod: "equal", selected: [] }).ok).toBe(false);
    expect(preview({ payerId: "missing" }).ok).toBe(false);
  });
  it("checks item assignments, adjustments and payments against the computed total", () => {
    const item = {
      description: "Lunch",
      amount: "9",
      participantIds: ["a", "b"],
    };
    const draft: Partial<Draft> = {
      splitMethod: "itemized",
      items: [item],
      taxInput: "1",
      multiPayer: true,
      contributionsInput: { a: "10" },
    };
    expect(preview(draft)).toMatchObject({ ok: true, totalMinor: 1000 });
    expect(preview({ ...draft, taxInput: "1.01" }).ok).toBe(false);
    expect(
      preview({ ...draft, items: [{ ...item, participantIds: [] }] }).ok,
    ).toBe(false);
    expect(preview({ ...draft, discountInput: "11" }).ok).toBe(false);
  });
  it("enforces standalone payer rules for single vs multiple friends", () => {
    expect(
      preview({
        scopeType: "standalone",
        splitMethod: "equal",
        selected: ["a", "b"],
        payerId: "a",
      }).ok,
    ).toBe(true);
    expect(
      preview({
        scopeType: "standalone",
        splitMethod: "equal",
        selected: ["a", "b"],
        payerId: "b",
      }).ok,
    ).toBe(true);
    expect(
      preview({
        scopeType: "standalone",
        splitMethod: "equal",
        selected: ["a", "b", "c"],
        payerId: "a",
      }).ok,
    ).toBe(true);
    expect(
      preview({
        scopeType: "standalone",
        splitMethod: "equal",
        selected: ["a", "b", "c"],
        payerId: "b",
      }),
    ).toMatchObject({
      ok: false,
      message: expect.stringContaining("multiple friends"),
    });
    expect(
      preview({
        scopeType: "standalone",
        splitMethod: "equal",
        selected: ["a", "b", "c"],
        multiPayer: true,
        contributionsInput: { a: "6", b: "4" },
      }),
    ).toMatchObject({
      ok: false,
      message: expect.stringContaining("multiple friends"),
    });
  });
});
