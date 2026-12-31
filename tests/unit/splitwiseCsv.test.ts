import { expect, it } from "vitest";
import {
  buildSplitwisePreview, detectImportFormat, parseCsv, serializeSplitwiseCsv,
  suggestSplitwiseColumnMapping,
} from "../../packages/core/src";
import { exportAccountDataInputSchema } from "../../packages/schemas/src";

const a = { personId: "a", displayName: "Ava" };
const b = { personId: "b", displayName: "Ben" };
const c = { personId: "c", displayName: "Cam, Jr." };
const dinner = {
  expenseDate: "2026-10-11T19:00:00.000Z",
  description: 'Dinner, "Sunday"',
  category: "Food",
  currency: "USD",
  totalMinor: 10001,
  splitMethod: "exact",
  participants: [
    { ...a, paidMinor: 7001, shareMinor: 3000 },
    { ...b, paidMinor: 3000, shareMinor: 2500 },
    { ...c, paidMinor: 0, shareMinor: 4501 },
  ],
};
const payment = {
  settlementDate: "2026-10-12",
  note: null,
  currency: "USD",
  amountMinor: 1500,
  fromPersonId: "c", fromName: c.displayName,
  toPersonId: "a", toName: a.displayName,
};

it("exports chronological signed amounts and separate currency totals that the preview skips", () => {
  const hotel = {
    ...dinner, expenseDate: "2026-10-13", currency: "JPY", totalMinor: 900,
    description: "Hotel", splitMethod: "imported_net",
    participants: [a, b].map(p => ({ ...p, paidMinor: 0, shareMinor: 0 })),
    importedNet: { netAllocations: [{ ...a, netMinor: -450 }, { ...b, netMinor: 450 }] },
  };
  const content = serializeSplitwiseCsv([a, b], [hotel, dinner], [payment]);
  expect(detectImportFormat(content)).toBe("splitwise_csv");
  const csv = parseCsv(content);
  expect(csv.errors).toEqual([]);
  expect(csv.headers).toEqual(["Date", "Description", "Category", "Cost", "Currency", "Ava", "Ben", "Cam, Jr."]);
  expect(csv.rows.map(r => r.cells)).toEqual([
    ["2026-10-11", dinner.description, "Food", "100.01", "USD", "40.01", "5.00", "-45.01"],
    ["2026-10-12", "Cam, Jr. paid Ava", "Payment", "15.00", "USD", "-15.00", "0.00", "15.00"],
    ["2026-10-13", "Hotel", "Food", "900", "JPY", "-450", "450", "0"],
    ["", "Total balance", "", "", "USD", "25.01", "5.00", "-30.01"],
    ["", "Total balance", "", "", "JPY", "-450", "450", "0"],
  ]);
  const preview = buildSplitwisePreview({ content, people: [a, b, c], assumeSinglePayer: false });
  expect(preview.rows.map(r => [r.kind, r.status])).toEqual([
    ["imported_net", "ready"], ["repayment", "ready"], ["imported_net", "ready"],
    ["summary", "skipped"], ["summary", "skipped"],
  ]);
  expect(preview.rows[1]?.netAllocations.find(n => n.personId === "c")?.netMinor).toBe(1500);
});

it("keeps colliding and reserved headers distinct and treats formula-like text as literal", () => {
  const members = ["Alex", "alex", "Cost", "Paid By", "billmatesCsvVersion", "=SUM(A1)"]
    .map((displayName, i) => ({ personId: String(i), displayName }));
  const content = serializeSplitwiseCsv(members, [
    { ...dinner, description: "=1+2", category: "@test" },
  ], [{ ...payment, note: " +123" }]);
  const csv = parseCsv(content);
  expect(csv.errors).toEqual([]);
  expect(detectImportFormat(content)).toBe("splitwise_csv");
  expect(suggestSplitwiseColumnMapping(csv.headers).netColumns).toEqual([
    "Alex", "alex (2)", "Cost (2)", "Paid By (2)", "billmatesCsvVersion (2)", "'=SUM(A1)",
    "Ava", "Ben", "Cam, Jr.",
  ]);
  expect(csv.rows[0]?.cells.slice(1, 3)).toEqual(["'=1+2", "'@test"]);
  expect(csv.rows[1]?.cells[1]).toBe("' +123");
});

it("rejects invalid ledger inputs and requires a group only for Splitwise", () => {
  expect(() => serializeSplitwiseCsv([], [{ ...dinner, totalMinor: 10000 }], [])).toThrow();
  expect(() => serializeSplitwiseCsv([], [{ ...dinner, splitMethod: "imported_net" }], [])).toThrow();
  expect(exportAccountDataInputSchema.safeParse({ format: "splitwise_csv" }).success).toBe(false);
  expect(exportAccountDataInputSchema.parse({})).toEqual({ format: "json" });
  expect(exportAccountDataInputSchema.parse({ format: "csv" })).toEqual({ format: "csv" });
});
