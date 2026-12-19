import { describe, expect, it } from "vitest";
import {
  buildSplitwisePreview,
  splitwiseShares,
  computeImportedNetDeltas,
  computeProjectedImportBalances,
  convertMinorUnits,
  detectImportFormat,
  parseBillMatesCsv,
  parseCsv,
  parseImportDate,
  parseSignedDecimalToMinorUnits,
  serializeBillMatesCsv,
  serializeCsv,
  summarizeCurrencyEstimate,
} from "../../packages/core/src";

describe("Phase 6 migration, CSV/JSON parsing and currency estimates", () => {
  it("parses RFC-4180 CSV with quoted commas, escaped quotes, newlines and delimiters", () => {
    const csv =
      '\uFEFFDate,Description,Category,Cost,Currency,Anay,Priya\r\n2026-04-01,"Dinner, ""Goa""\nNight",Food,100.00,USD,50.00,-50.00\r\n';
    const parsed = parseCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.delimiter).toBe(",");
    expect(parsed.headers).toEqual([
      "Date",
      "Description",
      "Category",
      "Cost",
      "Currency",
      "Anay",
      "Priya",
    ]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.cells[1]).toBe('Dinner, "Goa"\nNight');

    const semi = parseCsv("Date;Description;Cost\n2026-04-01;Chai;20.00\n");
    expect(semi.delimiter).toBe(";");
    expect(semi.rows[0]?.cells).toEqual(["2026-04-01", "Chai", "20.00"]);

    const roundTrip = serializeCsv(["A", "B"], [['hello, "world"', "123"]]);
    expect(parseCsv(roundTrip).rows[0]?.cells).toEqual([
      'hello, "world"',
      "123",
    ]);
  });

  it("parses signed decimal amounts and dates accurately per currency", () => {
    expect(parseSignedDecimalToMinorUnits("$1,250.50", "USD")).toBe(125050);
    expect(parseSignedDecimalToMinorUnits("(50.25)", "USD")).toBe(-5025);
    expect(parseSignedDecimalToMinorUnits("−₹300.00", "INR")).toBe(-30000);
    expect(parseSignedDecimalToMinorUnits("¥1500", "JPY")).toBe(1500);
    expect(parseSignedDecimalToMinorUnits("10.50", "JPY")).toBeNull();
    expect(parseSignedDecimalToMinorUnits("10.123", "USD")).toBeNull();

    expect(parseImportDate("2026-04-05")).toBe("2026-04-05");
    expect(parseImportDate("04/15/2026")).toBe("2026-04-15");
    expect(parseImportDate("25/04/2026")).toBe("2026-04-25");
    expect(parseImportDate("2026-02-30")).toBeNull();
  });

  it("round-trips BillMates CSV records with multi-payer and itemized metadata", () => {
    const csv = serializeBillMatesCsv([
      {
        recordType: "expense",
        sourceId: "exp_1",
        groupId: "grp_1",
        groupName: "Goa trip",
        date: "2026-04-01",
        description: "Team dinner",
        category: "Food",
        tags: ["dinner", "goa"],
        currency: "INR",
        totalMinor: 100000,
        splitMethod: "shares",
        participants: [
          {
            personId: "u1",
            displayName: "Anay",
            paidMinor: 70000,
            shareMinor: 50000,
          },
          {
            personId: "u2",
            displayName: "Priya",
            paidMinor: 30000,
            shareMinor: 25000,
          },
          {
            personId: "g1",
            displayName: "Dev",
            paidMinor: 0,
            shareMinor: 25000,
          },
        ],
        contributions: [
          { personId: "u1", paidMinor: 70000 },
          { personId: "u2", paidMinor: 30000 },
        ],
        weightedShares: [
          { personId: "u1", weight: 2 },
          { personId: "u2", weight: 1 },
          { personId: "g1", weight: 1 },
        ],
        status: "active",
      },
      {
        recordType: "repayment",
        sourceId: "set_1",
        groupId: "grp_1",
        groupName: "Goa trip",
        date: "2026-04-02",
        description: "Repayment",
        category: "Repayment",
        tags: [],
        currency: "INR",
        fromPersonId: "g1",
        toPersonId: "u1",
        amountMinor: 10000,
        note: "UPI",
        status: "active",
      },
    ]);

    expect(detectImportFormat(csv)).toBe("billmates_csv");
    const parsed = parseBillMatesCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.records).toHaveLength(2);
    expect(parsed.records[0]?.totalMinor).toBe(100000);
    expect(parsed.records[0]?.contributions).toHaveLength(2);
    expect(parsed.records[0]?.tags).toEqual(["dinner", "goa"]);
    expect(parsed.records[1]?.recordType).toBe("repayment");
    expect(parsed.records[1]?.amountMinor).toBe(10000);
  });

  it.each([true, false])("recognizes General settlements and dated totals (infer payer %s)", (assumeSinglePayer) => {
    const { rows } = buildSplitwisePreview({
      assumeSinglePayer,
      people: ["Alex", "Sam", "Jo"].map((personId) => ({
        personId, displayName: personId, status: "active" as const,
      })),
      content: [
        "Date,Description,Category,Cost,Currency,Alex,Sam,Jo",
        "2026-01-01,Alex settlement,General,10,USD,10,-10,0",
        "2026-01-02,Settlement from Sam,General,8,USD,-8,8,0",
        "2026-01-03,Settlement,General,10,USD,-8,8,0",
        "2026-01-04,Settlement,General,10,USD,-5,-5,10",
        "2026-01-05,Settlement,Travel,10,USD,-10,10,0",
        "2026-01-06,Total balance, ,10,USD,-10,10,0",
        "2026-01-07,Total balance, , ,USD,-8,8,0",
      ].join("\n"),
    });
    expect(rows.map((r) => r.status)).toEqual(["ready", "ready", "held", "held", "held", "ready", "skipped"]);
    expect(rows.slice(0, 2).map((r) => r.kind)).toEqual(["repayment", "repayment"]);
    expect(rows[0]?.issues[0]?.message).toBe("Alex paid Sam");
    expect(rows[1]?.issues[0]?.message).toBe("Sam paid Alex");
    expect(rows[6]?.kind).toBe("summary");
  });

  it("infers only single-credit expenses and resolves payments by signed amount", () => {
    const preview = buildSplitwisePreview({
      assumeSinglePayer: true,
      people: ["Alex", "Sam", "Jo"].map((personId) => ({
        personId,
        displayName: personId,
        status: "active" as const,
      })),
      content: [
        "Date,Description,Category,Cost,Currency,Alex,Sam,Jo",
        "2026-01-01,Cafe,Food,12.50,USD,7.75,-2.15,-5.60",
        "2026-01-02,S. paid A.,Payment,4.25,USD,-4.25,4.25,0",
        "2026-01-03,Refund,Payment,5.25,USD,-4.25,4.25,0",
        "2026-01-04,Trip,Travel,10,USD,2,3,-5",
      ].join("\n"),
    });
    expect(preview.rows.map((r) => r.kind)).toEqual([
      "expense",
      "repayment",
      "held",
      "imported_net",
    ]);
    expect(
      splitwiseShares(preview.rows[0]!).map((p) => [p.paidMinor, p.shareMinor]),
    ).toEqual([
      [1250, 475],
      [0, 215],
      [0, 560],
    ]);
  });

  it("previews Splitwise CSV rows, holds ambiguous/unbalanced rows and preserves imported_net entries", () => {
    const csv = [
      "Date,Description,Category,Cost,Currency,Anay,Priya,Dev",
      "2026-04-01,Hotel deposit,Lodging,100.00,USD,50.00,-50.00,0.00",
      "2026-04-02,Priya paid Anay,Payment,25.00,USD,-25.00,25.00,0.00",
      "2026-04-03,Broken row,Food,40.00,USD,20.00,-10.00,0.00",
      "2026-04-04,Coffee,Food,10.00,INR,5.00,-5.00,0.00",
      "2026-04-04,Coffee,Food,10.00,INR,5.00,-5.00,0.00",
      ",Total balance,,145.00,USD,50.00,-35.00,0.00",
    ].join("\n");

    expect(detectImportFormat(csv)).toBe("splitwise_csv");

    const preview = buildSplitwisePreview({
      content: csv,
      people: [
        { personId: "u1", displayName: "Anay", status: "active" },
        { personId: "u2", displayName: "Priya", status: "active" },
        { personId: "g1", displayName: "Dev", status: "active" },
        { personId: "g2", displayName: "Dev", status: "active" },
      ],
    });

    expect(preview.rows).toHaveLength(6);
    expect(preview.rows[0]?.kind).toBe("imported_net");
    expect(preview.rows[0]?.status).toBe("ready");
    expect(preview.rows[0]?.netAllocations).toEqual([
      {
        personId: "u1",
        displayName: "Anay",
        netMinor: 5000,
        rawHeader: "Anay",
      },
      {
        personId: "u2",
        displayName: "Priya",
        netMinor: -5000,
        rawHeader: "Priya",
      },
    ]);
    expect(preview.rows[1]?.kind).toBe("repayment");
    // Unbalanced net held
    expect(preview.rows[2]?.status).toBe("held");
    // Identical rows preserved as ready with duplicate warning on second row
    expect(preview.rows[3]?.status).toBe("ready");
    expect(preview.rows[4]?.status).toBe("ready");
    expect(preview.rows[4]?.duplicateCandidate).toBe(true);
    // Summary row skipped
    expect(preview.rows[5]?.kind).toBe("summary");
    expect(preview.rows[5]?.status).toBe("skipped");
    // Duplicate "Dev" surfaces as unresolved/ambiguous
    expect(
      preview.unresolvedParticipants.some((u) => u.rawName === "Dev"),
    ).toBe(true);

    const projected = computeProjectedImportBalances(
      preview.rows.map((r) => ({
        status: r.status,
        kind: r.kind,
        currency: r.currency,
        amountMinor: r.amountMinor,
        netAllocations: r.netAllocations,
      })),
    );
    expect(projected.totalsByCurrency).toEqual([
      { currency: "INR", expenseTotalMinor: 2000, netMinor: 1000 },
      { currency: "USD", expenseTotalMinor: 10000, netMinor: 5000 },
    ]);
  });

  it("computes zero-sum imported net deltas and rejects unbalanced allocations", () => {
    const deltas = computeImportedNetDeltas([
      { personId: "u1", netMinor: 5000 },
      { personId: "u2", netMinor: -3000 },
      { personId: "u3", netMinor: -2000 },
    ]);
    expect(deltas.netDeltas.reduce((s, d) => s + d.deltaMinor, 0)).toBe(0);
    expect(deltas.pairDeltas).toHaveLength(2);
    expect(() =>
      computeImportedNetDeltas([
        { personId: "u1", netMinor: 5000 },
        { personId: "u2", netMinor: -4000 },
      ]),
    ).toThrow();
  });

  it("calculates informational currency estimates and flags missing rates without altering original debts", () => {
    const snapshot = {
      baseCurrency: "INR",
      rates: { INR: 1, USD: 0.012, JPY: 1.8 },
      rateDate: "2026-04-15",
      fetchedAt: "2026-04-15T10:00:00.000Z",
    };

    expect(convertMinorUnits(1200, "USD", "INR", snapshot)).toBe(100000);
    expect(convertMinorUnits(180, "JPY", "INR", snapshot)).toBe(10000);
    expect(convertMinorUnits(5000, "AED", "INR", snapshot)).toBeNull();

    const summary = summarizeCurrencyEstimate({
      balances: [
        { currency: "INR", netMinor: 30000 },
        { currency: "USD", netMinor: 1200 },
        { currency: "AED", netMinor: -5000 },
      ],
      displayCurrency: "INR",
      snapshot,
    });

    expect(summary.complete).toBe(false);
    expect(summary.missingCurrencies).toEqual(["AED"]);
    expect(summary.convertedNetMinor).toBe(130000);
    expect(summary.originals.find((o) => o.currency === "AED")?.netMinor).toBe(
      -5000,
    );
    expect(
      summary.originals.find((o) => o.currency === "AED")?.convertedNetMinor,
    ).toBeNull();

    const noRateSummary = summarizeCurrencyEstimate({
      balances: [
        { currency: "INR", netMinor: 30000 },
        { currency: "USD", netMinor: 1200 },
      ],
      displayCurrency: "INR",
      snapshot: null,
    });
    expect(noRateSummary.complete).toBe(false);
    expect(noRateSummary.missingCurrencies).toEqual(["USD"]);
    expect(noRateSummary.convertedNetMinor).toBe(30000);
  });
});
