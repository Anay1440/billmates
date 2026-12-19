import { describe, expect, it } from "vitest";
import {
  buildSplitwisePreview,
  formatIsoDateOnly,
  parseBillMatesCsv,
  parseCsv,
  parseImportDate,
  parseSignedDecimalToMinorUnits,
} from "../../packages/core/src";
import { checkImportSplit } from "../../functions/src/api/checkImportSplit";
import { normalizeImportEntries } from "../../functions/src/api/normalizeImportEntries";
import type { NormalizedBillMatesEntry } from "../../functions/src/api/normalizeImportEntries";

describe("CSV import safeguards", () => {
  it.each([
    'A,B\n1,"2',
    'A,B\n1,"2"3',
    'A,B\n1,2"3',
    "A,B\n1,2\n3,4,5",
    "A,B\n1",
    "A,A\n1,2",
    "A,a\n1,2",
    "A, \n1,2",
  ])("blocks the entire file on malformed structure %j", (content) => {
    const parsed = parseCsv(content);
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.rows).toEqual([]);
  });

  it("detects delimiters after blank lines and quoted newlines", () => {
    const parsed = parseCsv('\uFEFF\r\n"First\nname";Amount\rSam;1.20\r');
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0]?.cells).toEqual(["Sam", "1.20"]);
  });

  it.each([
    "12,50",
    "1,,000",
    "1,000.5,0",
    "--12",
    "-$-12",
    "(-12)",
    "EUR 12",
    "9999999999999999",
  ])("rejects unsafe or ambiguous USD amounts %s", (raw) =>
    expect(parseSignedDecimalToMinorUnits(raw, "USD")).toBeNull(),
  );

  it("preserves supported grouping and zero-decimal currencies", () => {
    expect(parseSignedDecimalToMinorUnits("INR 1,23,456.78", "INR")).toBe(
      12345678,
    );
    expect(parseSignedDecimalToMinorUnits("JPY -1,000.00", "JPY")).toBe(-1000);
    expect(parseSignedDecimalToMinorUnits("JPY 1.01", "JPY")).toBeNull();
    expect(parseSignedDecimalToMinorUnits("($1,000.01)", "USD")).toBe(-100001);
  });

  it.each(["1", "2026-02-29", "2026-01-01 wrong", "2026-02-01T25:00"])(
    "does not guess invalid dates %s",
    (value) => expect(parseImportDate(value)).toBeNull(),
  );

  it("validates ISO timestamps while extracting their date", () => {
    expect(formatIsoDateOnly("2026-04-01T12:00:00.000Z")).toBe("2026-04-01");
    expect(formatIsoDateOnly("2026-02-30T12:00:00.000Z")).toBeNull();
    expect(formatIsoDateOnly("2026-02-30")).toBeNull();
  });

  it("blocks out-of-range integer cells in BillMates CSV", () => {
    const parsed = parseBillMatesCsv(
      "billmatesCsvVersion,recordType,sourceId,currency,totalMinor\n" +
        "1,expense,e1,USD,99999999999999999999",
    );
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.records).toEqual([]);
  });

  it("rejects duplicate source IDs in BillMates JSON", () => {
    const expense = {
      sourceId: "dup",
      expenseId: "exp_1",
      groupId: "g1",
      groupName: "G",
      scopeId: "g1",
      scopeType: "group",
      description: "A",
      currency: "USD",
      totalMinor: 100,
      splitMethod: "equal",
      category: "General",
      tags: [],
      participants: [
        { personId: "a", displayName: "A", paidMinor: 100, shareMinor: 100 },
      ],
      participantIds: ["a"],
      pairAllocations: [],
      expenseDate: "2026-04-01",
      createdBy: "u1",
      createdByName: "A",
      sourceChannel: "web",
      sourceLabel: "Web",
      status: "active",
      version: 1,
      createdAt: "2026-04-01T00:00:00.000Z",
      updatedAt: "2026-04-01T00:00:00.000Z",
    };
    const content = JSON.stringify({
      format: "billmates-export",
      version: 1,
      exportedAt: "2026-04-01T00:00:00.000Z",
      groups: [],
      expenses: [expense, { ...expense, expenseId: "exp_2" }],
      settlements: [],
    });
    expect(() =>
      normalizeImportEntries(
        {
          input: {
            groupId: "g1",
            format: "auto",
            content,
            participantMappings: {},
          },
        },
        "billmates_json",
      ),
    ).toThrow(/Duplicate sourceId/);
  });

  it("distinguishes real transactions from totals and holds impossible net amounts", () => {
    const preview = buildSplitwisePreview({
      people: ["A", "B", "C"].map((personId) => ({
        personId,
        displayName: personId,
      })),
      content: [
        "Date,Description,Cost,Currency,A,B,C",
        "2026-04-01,Total Wine,20,USD,10,-10,0",
        "2026-04-02,Taxi,20,USD,11,11,-22",
        ",Total balance,40,USD,21,1,-22",
      ].join("\n"),
    });
    expect(preview.rows.map((row) => row.status)).toEqual([
      "ready",
      "held",
      "skipped",
    ]);
  });

  it.each([
    "2,expense,e1,USD,[]",
    "1,expense,,USD,[]",
    "1,expense,e1,USD,[",
    "1,expense,e2,USD,[]",
  ])("blocks unsupported, malformed or duplicate native rows %s", (row) => {
    const parsed = parseBillMatesCsv(
      "billmatesCsvVersion,recordType,sourceId,currency,tagsJson\n1,expense,e2,USD,[]\n" +
        row,
    );
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.records).toEqual([]);
  });

  it("preserves exact balances when a payer was outside an equal split", () => {
    const entry: NormalizedBillMatesEntry = {
      rowNumber: 2,
      rowId: "row_2",
      sourceId: "e1",
      sourceRowId: "e1",
      recordType: "expense",
      date: "2026-04-01",
      description: "Cafe",
      category: "Food",
      tags: [],
      currency: "USD",
      amountMinor: 1000,
      splitMethod: "equal",
      status: "active",
      participants: [
        { personId: "a", displayName: "A", paidMinor: 1000, shareMinor: 0 },
        { personId: "b", displayName: "B", paidMinor: 0, shareMinor: 1000 },
      ],
      contributions: [],
      exactShares: [],
      percentageShares: [],
      weightedShares: [],
    };
    expect(checkImportSplit(entry, 1000)).toBe("exact");
    expect(
      checkImportSplit(
        { ...entry, contributions: [{ personId: "b", paidMinor: 1000 }] },
        1000,
      ),
    ).toBe("invalid");
    expect(
      checkImportSplit(
        {
          ...entry,
          participants: entry.participants.map((p) => ({
            ...p,
            shareMinor: 500,
          })),
        },
        1000,
      ),
    ).toBe("equal");
  });
});
