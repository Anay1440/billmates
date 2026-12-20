import { describe, expect, it } from "vitest";
import {
  formatMultiCurrencySum,
  formatSignedMultiCurrency,
  groupBalancesByPerson,
  groupObligationsByPair,
} from "../../apps/web/src/common/multiCurrency";

const inrSnapshot = {
  baseCurrency: "INR",
  // 1 INR = 0.012 USD -> $10 ≈ ₹833.33
  rates: {
    INR: 1,
    USD: 0.012,
  },
  rateDate: "2026-12-18",
};

describe("formatMultiCurrencySum", () => {
  it("joins multiple currencies with + and appends approximate converted total", () => {
    const res = formatMultiCurrencySum({
      amounts: [
        { currency: "USD", amountMinor: 1000 },
        { currency: "INR", amountMinor: 95000 },
      ],
      displayCurrency: "INR",
      snapshot: inrSnapshot,
    });

    expect(res.approxMinor).toBe(95000 + 83333);
    expect(res.text).toBe("₹950 + $10 ≈ ₹1,783.33");
  });

  it("omits ≈ when exchange rates are missing", () => {
    const res = formatMultiCurrencySum({
      amounts: [
        { currency: "INR", amountMinor: 95000 },
        { currency: "USD", amountMinor: 1000 },
      ],
      displayCurrency: "INR",
      snapshot: null,
    });

    expect(res.approxMinor).toBeNull();
    expect(res.text).toBe("₹950 + $10");
  });

  it("omits ≈ for a single amount already in display currency", () => {
    const res = formatMultiCurrencySum({
      amounts: [{ currency: "INR", amountMinor: 50000 }],
      displayCurrency: "INR",
      snapshot: inrSnapshot,
    });

    expect(res.approxMinor).toBeNull();
    expect(res.text).toBe("₹500");
  });
});

describe("formatSignedMultiCurrency", () => {
  it("formats same-direction multi-currency entries as one line", () => {
    const res = formatSignedMultiCurrency({
      entries: [
        { currency: "INR", amountMinor: -95000 },
        { currency: "USD", amountMinor: -1000 },
      ],
      displayCurrency: "INR",
      snapshot: inrSnapshot,
      positivePrefix: "Is owed",
      negativePrefix: "Owes",
    });

    expect(res?.parts).toEqual([
      { label: "Owes ", amount: "₹950 + $10 ≈ ₹1,783.33", tone: "negative" },
    ]);
    expect(res?.approxNetMinor).toBe(-178333);
  });

  it("formats mixed-direction entries on one line with approximate net", () => {
    const res = formatSignedMultiCurrency({
      entries: [
        { currency: "INR", amountMinor: 95000 },
        { currency: "USD", amountMinor: -1000 },
      ],
      displayCurrency: "INR",
      snapshot: inrSnapshot,
      positivePrefix: "Owes you",
      negativePrefix: "You owe",
    });

    expect(res?.parts).toEqual([
      { label: "Owes you ", amount: "₹950", tone: "positive" },
      { label: " · you owe ", amount: "$10", tone: "negative" },
      { label: " ≈ Owes you ", amount: "₹116.67", tone: "positive" },
    ]);
    expect(res?.approxNetMinor).toBe(11667);
  });

  it("preserves both directions even if the same-currency obligations cancel", () => {
    const args = {
      entries: [
        { currency: "INR", amountMinor: 5000 },
        { currency: "INR", amountMinor: -5000 },
      ],
      displayCurrency: "INR",
      snapshot: inrSnapshot,
      positivePrefix: "You are owed",
      negativePrefix: "You owe",
    } as const;
    expect(formatSignedMultiCurrency(args)?.parts).toEqual([
      { label: "You are owed ", amount: "₹50", tone: "positive" },
      { label: " · you owe ", amount: "₹50", tone: "negative" },
    ]);
    expect(formatSignedMultiCurrency({ ...args, entries: [] })).toBeNull();
  });
});

describe("groupBalancesByPerson", () => {
  it("combines multiple currencies for the same person into one row", () => {
    const grouped = groupBalancesByPerson(
      [
        {
          personId: "alice",
          uid: "alice",
          displayName: "Alice",
          currency: "USD",
          netMinor: 1000,
        },
        {
          personId: "alice",
          uid: "alice",
          displayName: "Alice",
          currency: "INR",
          netMinor: 95000,
        },
        {
          personId: "bob",
          uid: "bob",
          displayName: "Bob",
          currency: "INR",
          netMinor: 0,
        },
      ],
      "INR",
    );

    expect(grouped).toEqual([
      {
        personId: "alice",
        uid: "alice",
        displayName: "Alice",
        entries: [
          { currency: "INR", amountMinor: 95000 },
          { currency: "USD", amountMinor: 1000 },
        ],
      },
    ]);
  });
});

describe("groupObligationsByPair", () => {
  it("combines same-direction obligations between two people across currencies", () => {
    const grouped = groupObligationsByPair(
      [
        {
          fromPersonId: "alice",
          fromName: "Alice",
          toPersonId: "bob",
          toName: "Bob",
          currency: "INR",
          amountMinor: 95000,
        },
        {
          fromPersonId: "alice",
          fromName: "Alice",
          toPersonId: "bob",
          toName: "Bob",
          currency: "USD",
          amountMinor: 1000,
        },
      ],
      "INR",
    );

    expect(grouped).toEqual([
      {
        pairKey: "alice__bob",
        personAId: "alice",
        personAName: "Alice",
        personBId: "bob",
        personBName: "Bob",
        amounts: [
          { currency: "INR", signedMinor: 95000 },
          { currency: "USD", signedMinor: 1000 },
        ],
      },
    ]);
  });

  it("keeps opposite-direction obligations between the same two people in one row", () => {
    const grouped = groupObligationsByPair(
      [
        {
          fromPersonId: "alice",
          fromName: "Alice",
          toPersonId: "bob",
          toName: "Bob",
          currency: "INR",
          amountMinor: 95000,
        },
        {
          fromPersonId: "bob",
          fromName: "Bob",
          toPersonId: "alice",
          toName: "Alice",
          currency: "USD",
          amountMinor: 1000,
        },
      ],
      "INR",
    );

    expect(grouped).toEqual([
      {
        pairKey: "alice__bob",
        personAId: "alice",
        personAName: "Alice",
        personBId: "bob",
        personBName: "Bob",
        amounts: [
          { currency: "INR", signedMinor: 95000 },
          { currency: "USD", signedMinor: -1000 },
        ],
      },
    ]);
  });
});
