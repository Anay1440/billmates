import { describe, expect, it } from "vitest";
import {
  distributeSplit,
  partialPercentageShares,
  getExactSplitRemainder,
  getPercentageSplitRemainder,
} from "../../apps/web/src/utils/splitRemainder";

describe("getExactSplitRemainder", () => {
  it("suggests leftover for the second participant when the first is filled", () => {
    const result = getExactSplitRemainder({
      amount: "100",
      currency: "INR",
      selectedIds: ["a", "b"],
      values: { a: "35" },
    });
    expect(result).toEqual({
      personId: "b",
      inputValue: "65",
      displayValue: "₹65",
    });
  });

  it("suggests leftover for the first participant when the second is filled", () => {
    const result = getExactSplitRemainder({
      amount: "100",
      currency: "USD",
      selectedIds: ["a", "b"],
      values: { b: "42.5" },
    });
    expect(result).toEqual({
      personId: "a",
      inputValue: "57.50",
      displayValue: "$57.50",
    });
  });

  it("suggests leftover for the last remaining empty participant in a group", () => {
    expect(
      getExactSplitRemainder({
        amount: "900",
        currency: "INR",
        selectedIds: ["a", "b", "c"],
        values: { a: "300" },
      }),
    ).toBeNull();

    expect(
      getExactSplitRemainder({
        amount: "900",
        currency: "INR",
        selectedIds: ["a", "b", "c"],
        values: { a: "250", c: "350" },
      }),
    ).toEqual({
      personId: "b",
      inputValue: "300",
      displayValue: "₹300",
    });
  });

  it("handles fractional minor units without floating-point drift", () => {
    expect(
      getExactSplitRemainder({
        amount: "100",
        currency: "USD",
        selectedIds: ["a", "b", "c"],
        values: { a: "33.33", b: "33.33" },
      }),
    ).toEqual({
      personId: "c",
      inputValue: "33.34",
      displayValue: "$33.34",
    });
  });

  it("supports zero-decimal currencies and zero remainder", () => {
    expect(
      getExactSplitRemainder({
        amount: "1000",
        currency: "JPY",
        selectedIds: ["a", "b"],
        values: { a: "400" },
      }),
    ).toEqual({
      personId: "b",
      inputValue: "600",
      displayValue: "¥600",
    });

    expect(
      getExactSplitRemainder({
        amount: "100",
        currency: "INR",
        selectedIds: ["a", "b"],
        values: { a: "100" },
      }),
    ).toEqual({
      personId: "b",
      inputValue: "0",
      displayValue: "₹0",
    });
  });

  it("returns null when total is missing, exceeded, all filled, or an input is invalid", () => {
    expect(
      getExactSplitRemainder({
        amount: "",
        currency: "INR",
        selectedIds: ["a", "b"],
        values: { a: "50" },
      }),
    ).toBeNull();
    expect(
      getExactSplitRemainder({
        amount: "100",
        currency: "INR",
        selectedIds: ["a", "b"],
        values: { a: "120" },
      }),
    ).toBeNull();
    expect(
      getExactSplitRemainder({
        amount: "100",
        currency: "INR",
        selectedIds: ["a", "b"],
        values: { a: "50", b: "40" },
      }),
    ).toBeNull();
    expect(
      getExactSplitRemainder({
        amount: "100",
        currency: "INR",
        selectedIds: ["a", "b"],
        values: {},
      }),
    ).toBeNull();
    expect(
      getExactSplitRemainder({
        amount: "100",
        currency: "INR",
        selectedIds: ["a", "b"],
        values: { a: "abc" },
      }),
    ).toBeNull();
    expect(
      getExactSplitRemainder({
        amount: "100",
        currency: "INR",
        selectedIds: ["a"],
        values: {},
      }),
    ).toBeNull();
  });
});

describe("getPercentageSplitRemainder", () => {
  it("suggests 20% for the second participant when the first is 80%", () => {
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b"],
        values: { a: "80" },
      }),
    ).toEqual({
      personId: "b",
      inputValue: "20",
      displayValue: "20%",
    });
  });

  it("suggests 20% for the first participant when the second is 80%", () => {
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b"],
        values: { b: "80" },
      }),
    ).toEqual({
      personId: "a",
      inputValue: "20",
      displayValue: "20%",
    });
  });

  it("handles group splits and 4-decimal precision without floating-point drift", () => {
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b", "c"],
        values: { a: "33.33", b: "33.33" },
      }),
    ).toEqual({
      personId: "c",
      inputValue: "33.34",
      displayValue: "33.34%",
    });

    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b"],
        values: { b: "12.3456" },
      }),
    ).toEqual({
      personId: "a",
      inputValue: "87.6544",
      displayValue: "87.6544%",
    });
  });

  it("offers 0% when others already sum to 100%", () => {
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b"],
        values: { a: "100" },
      }),
    ).toEqual({
      personId: "b",
      inputValue: "0",
      displayValue: "0%",
    });
  });

  it("returns null when multiple are empty, all are filled, over 100%, or invalid", () => {
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b", "c"],
        values: { a: "50" },
      }),
    ).toBeNull();
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b"],
        values: { a: "50", b: "40" },
      }),
    ).toBeNull();
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b", "c"],
        values: { a: "60", b: "50" },
      }),
    ).toBeNull();
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b"],
        values: { a: "12.34567" },
      }),
    ).toBeNull();
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b"],
        values: { a: "-10" },
      }),
    ).toBeNull();
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a", "b"],
        values: { a: "105" },
      }),
    ).toBeNull();
    expect(
      getPercentageSplitRemainder({
        selectedIds: ["a"],
        values: {},
      }),
    ).toBeNull();
  });
});

it("shares the remainder among blanks only, preserving minor units and percentage precision", () => {
  const ids = ["a", "b", "c", "d"];
  expect(distributeSplit(ids, { a: "2", b: "0" }, 501, "INR", false)).toEqual({ c: "1.51", d: "1.50" });
  expect(distributeSplit(ids, { a: "0" }, null, "INR", true)).toEqual({
    b: "33.3334",
    c: "33.3333",
    d: "33.3333",
  });
  expect(distributeSplit(ids, { a: "-1" }, 501, "INR", false)).toBeNull();
  expect(partialPercentageShares(ids, { a: "25" }, 1200)).toEqual([{ personId: "a", shareMinor: 300 }]);
});
