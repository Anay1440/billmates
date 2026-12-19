import { formatIsoDateOnly, parseBillMatesCsv, parseImportDate } from "@billmates/core";
import {
  billMatesExportSchema,
  billMatesCsvFieldsSchema,
  type ConcreteImportFormat,
  type ImportPreviewInput,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { type SourcePersonHint } from "../common/migrationHelpers";

export interface NormalizedBillMatesEntry {
  readonly rowNumber: number;
  readonly rowId: string;
  readonly sourceId: string;
  readonly sourceRowId: string;
  readonly recordType: "expense" | "repayment";
  readonly date: string | null;
  readonly description: string;
  readonly category: string;
  readonly tags: string[];
  readonly currency: string;
  readonly amountMinor: number | null;
  readonly splitMethod: string | null;
  readonly participants: Array<{
    personId: string;
    displayName: string;
    paidMinor: number;
    shareMinor: number;
  }>;
  readonly contributions: Array<{ personId: string; paidMinor: number }>;
  readonly exactShares: Array<{ personId: string; shareMinor: number }>;
  readonly percentageShares: Array<{ personId: string; percent: number }>;
  readonly weightedShares: Array<{ personId: string; weight: number }>;
  readonly itemized?: {
    items: Array<{
      description?: string;
      amountMinor: number;
      participantIds: string[];
    }>;
    discountMinor?: number;
    taxMinor?: number;
    tipMinor?: number;
    adjustmentAllocations?: {
      discount?: Array<{ personId: string; shareMinor: number }>;
      tax?: Array<{ personId: string; shareMinor: number }>;
      tip?: Array<{ personId: string; shareMinor: number }>;
    };
  };
  readonly importedNetAllocations?: Array<{
    personId: string;
    displayName: string;
    netMinor: number;
  }>;
  readonly fromPersonId?: string | null;
  readonly toPersonId?: string | null;
  readonly note?: string | null;
  readonly status: string;
}

export function normalizeImportEntries(
  args: { input: ImportPreviewInput },
  detectedFormat: ConcreteImportFormat,
) {
  const sourcePeople = new Map<string, SourcePersonHint>();
  const normalizedEntries: NormalizedBillMatesEntry[] = [];

  if (detectedFormat === "billmates_json") {
    let rawJson: unknown;
    try {
      rawJson = JSON.parse(args.input.content.replace(/^\uFEFF/, ""));
    } catch {
      throw new HttpsError("invalid-argument", "Invalid JSON import content.");
    }
    const parsedExport = billMatesExportSchema.safeParse(rawJson);
    if (!parsedExport.success) {
      throw new HttpsError(
        "invalid-argument",
        parsedExport.error.issues[0]?.message ?? "Invalid BillMates JSON export format.",
      );
    }
    const data = parsedExport.data;
    const sourceIds = new Set<string>();
    const claimSourceId = (sourceId: string) => {
      if (sourceIds.has(sourceId)) {
        throw new HttpsError(
          "invalid-argument",
          `Duplicate sourceId in BillMates export: ${sourceId}.`,
        );
      }
      sourceIds.add(sourceId);
    };
    for (const grp of data.groups) {
      for (const m of grp.members) {
        sourcePeople.set(m.personId, {
          personId: m.personId,
          displayName: m.displayName,
          username: m.username,
        });
      }
    }
    let idx = 0;
    for (const exp of data.expenses) {
      idx += 1;
      claimSourceId(exp.sourceId);
      for (const p of exp.participants) {
        if (!sourcePeople.has(p.personId)) {
          sourcePeople.set(p.personId, {
            personId: p.personId,
            displayName: p.displayName,
          });
        }
      }
      const details = (exp.splitDetails ?? {}) as Record<string, unknown>;
      const percentageShares = Array.isArray(details.percentageShares)
        ? (details.percentageShares as Array<{
            personId: string;
            percent: number;
          }>)
        : [];
      const weightedShares = Array.isArray(details.weightedShares)
        ? (details.weightedShares as Array<{
            personId: string;
            weight: number;
          }>)
        : [];
      const itemized =
        exp.splitMethod === "itemized" && Array.isArray(details.items)
          ? {
              items: details.items as Array<{
                description?: string;
                amountMinor: number;
                participantIds: string[];
              }>,
              discountMinor: typeof details.discountMinor === "number" ? details.discountMinor : 0,
              taxMinor: typeof details.taxMinor === "number" ? details.taxMinor : 0,
              tipMinor: typeof details.tipMinor === "number" ? details.tipMinor : 0,
              adjustmentAllocations: details.adjustmentAllocations as
                | {
                    discount?: Array<{ personId: string; shareMinor: number }>;
                    tax?: Array<{ personId: string; shareMinor: number }>;
                    tip?: Array<{ personId: string; shareMinor: number }>;
                  }
                | undefined,
            }
          : undefined;
      const contributions = exp.participants
        .filter((p) => p.paidMinor > 0)
        .map((p) => ({ personId: p.personId, paidMinor: p.paidMinor }));
      const exactShares = exp.participants.map((p) => ({
        personId: p.personId,
        shareMinor: p.shareMinor,
      }));
      normalizedEntries.push({
        rowNumber: idx,
        rowId: `row_${idx}`,
        sourceId: exp.sourceId,
        sourceRowId: exp.importSource?.sourceRowId ?? `billmates:expense:${exp.sourceId}`,
        recordType: "expense",
        date: formatIsoDateOnly(exp.expenseDate),
        description: exp.description,
        category: exp.category,
        tags: exp.tags,
        currency: exp.currency,
        amountMinor: exp.totalMinor,
        splitMethod: exp.splitMethod,
        participants: exp.participants,
        contributions,
        exactShares,
        percentageShares,
        weightedShares,
        itemized,
        importedNetAllocations: exp.importedNet?.netAllocations,
        status: exp.status,
      });
    }
    for (const set of data.settlements) {
      idx += 1;
      claimSourceId(set.sourceId);
      if (!sourcePeople.has(set.fromPersonId)) {
        sourcePeople.set(set.fromPersonId, {
          personId: set.fromPersonId,
          displayName: set.fromName,
        });
      }
      if (!sourcePeople.has(set.toPersonId)) {
        sourcePeople.set(set.toPersonId, {
          personId: set.toPersonId,
          displayName: set.toName,
        });
      }
      normalizedEntries.push({
        rowNumber: idx,
        rowId: `row_${idx}`,
        sourceId: set.sourceId,
        sourceRowId: set.importSource?.sourceRowId ?? `billmates:settlement:${set.sourceId}`,
        recordType: "repayment",
        date: formatIsoDateOnly(set.settlementDate),
        description: set.note || `Repayment ${set.fromName} to ${set.toName}`,
        category: "Repayment",
        tags: [],
        currency: set.currency,
        amountMinor: set.amountMinor,
        splitMethod: null,
        participants: [],
        contributions: [],
        exactShares: [],
        percentageShares: [],
        weightedShares: [],
        fromPersonId: set.fromPersonId,
        toPersonId: set.toPersonId,
        note: set.note,
        status: set.status,
      });
    }
  } else {
    const parsedCsv = parseBillMatesCsv(args.input.content);
    if (parsedCsv.errors.length) throw new HttpsError("invalid-argument", parsedCsv.errors[0]!);
    parsedCsv.records.forEach((rec, index) => {
      const rowNumber = index + 2;
      const parsed = billMatesCsvFieldsSchema.safeParse(rec);
      if (!parsed.success) {
        const issue = parsed.error.issues[0]!;
        throw new HttpsError(
          "invalid-argument",
          "Row " + rowNumber + " (" + issue.path.join(".") + "): " + issue.message,
        );
      }
      const fields = parsed.data;
      const { participants, importedNet } = fields;
      for (const p of [...participants, ...(importedNet?.netAllocations ?? [])]) {
        if (!sourcePeople.has(p.personId))
          sourcePeople.set(p.personId, { personId: p.personId, displayName: p.displayName });
      }
      normalizedEntries.push({
        rowNumber,
        rowId: `row_${rowNumber}`,
        sourceId: rec.sourceId,
        sourceRowId: `billmates_csv:${rec.sourceId}`,
        recordType: rec.recordType,
        date: parseImportDate(rec.date),
        description: rec.description || "(no description)",
        category: rec.category || "General",
        tags: fields.tags,
        currency: rec.currency,
        amountMinor: rec.recordType === "expense" ? rec.totalMinor : rec.amountMinor,
        splitMethod: rec.splitMethod,
        participants,
        contributions: fields.contributions,
        exactShares: fields.exactShares,
        percentageShares: fields.percentageShares,
        weightedShares: fields.weightedShares,
        itemized: fields.itemized ?? undefined,
        importedNetAllocations: importedNet?.netAllocations,
        fromPersonId: rec.fromPersonId,
        toPersonId: rec.toPersonId,
        note: rec.note,
        status: rec.status,
      });
    });
  }
  return { sourcePeople, normalizedEntries };
}
