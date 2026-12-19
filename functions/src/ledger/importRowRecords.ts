import {
  computeImportedNetDeltas,
  computeSettlementDeltas,
  formatIsoDateOnly,
  parseImportDate,
  type ComputedLedgerDeltas,
} from "@billmates/core";
import {
  expenseSchema,
  settlementSchema,
  type ExpenseRecord,
  type ImportJob,
  type ImportJobRow,
  type SettlementRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { computeExpenseFromSpec, type LedgerPerson } from "../common/helpers";

export function importRecordDate(dateStr: string | null | undefined, fallbackIso: string): string {
  if (!dateStr) return fallbackIso;
  if (/^\d{4}-\d{2}-\d{2}T/.test(dateStr)) return dateStr;
  const parsed = formatIsoDateOnly(dateStr) ?? parseImportDate(dateStr);
  if (parsed) return `${parsed}T12:00:00.000Z`;
  return fallbackIso;
}

export type BuiltImportRecord =
  | { kind: "repayment"; settlement: SettlementRecord; deltas: ComputedLedgerDeltas }
  | { kind: "expense"; expense: ExpenseRecord; deltas: ComputedLedgerDeltas };

export function buildImportRecord(args: {
  row: ImportJobRow;
  job: ImportJob;
  refId: string;
  groupId: string;
  groupName: string;
  actorUid: string;
  actor: LedgerPerson;
  authorizedUids: string[];
  peopleByPersonId: ReadonlyMap<string, LedgerPerson>;
  peopleByUid: ReadonlyMap<string, LedgerPerson>;
  nowIso: string;
}): BuiltImportRecord {
  const {
    row,
    job,
    refId,
    groupId,
    groupName,
    actorUid,
    actor,
    authorizedUids,
    peopleByPersonId,
    peopleByUid,
    nowIso,
  } = args;
  const name = (id: string) => {
    const p = peopleByPersonId.get(id);
    if (p?.status !== "active")
      throw new HttpsError("failed-precondition", "An imported participant is no longer active.");
    return p.displayName;
  };
  const common = {
    scopeId: groupId,
    scopeType: "group",
    groupId,
    groupName,
    currency: row.currency,
    authorizedUids,
    status: "active",
    createdBy: actorUid,
    createdByName: actor.displayName,
    sourceChannel: "import",
    sourceLabel: "Import",
    createdAt: nowIso,
    updatedAt: nowIso,
    importSource: {
      importId: job.importId,
      sourceId: row.sourceId,
      sourceRowId: row.sourceRowId,
      format: job.format,
    },
  };
  if (row.kind === "repayment" && row.repayment) {
    const r = row.repayment;
    const settlement = settlementSchema.parse({
      ...common,
      ...r,
      settlementId: refId,
      fromName: name(r.fromPersonId),
      toName: name(r.toPersonId),
      note: r.note ?? null,
      settlementDate: importRecordDate(r.settlementDate, nowIso),
    });
    return { kind: "repayment", settlement, deltas: computeSettlementDeltas(settlement) };
  }
  const net = row.importedNet?.netAllocations.map((a) => ({
    ...a,
    displayName: name(a.personId),
  }));
  const computed = net
    ? {
        totalMinor: row.amountMinor,
        splitMethod: "imported_net" as const,
        importedNet: { ...row.importedNet, netAllocations: net },
        participants: net.map((a) => ({
          personId: a.personId,
          displayName: a.displayName,
          paidMinor: 0,
          shareMinor: 0,
        })),
        participantIds: net.map((a) => a.personId),
        deltas: computeImportedNetDeltas(net),
        splitDetails: {
          label: "Imported net entry",
          netAllocations: net,
        },
      }
    : computeExpenseFromSpec({
        spec: {
          ...row,
          splitMethod: row.splitMethod ?? "exact",
          amountMinor: row.splitMethod === "itemized" ? undefined : (row.amountMinor ?? undefined),
        },
        defaultPayerPersonId: actor.personId,
        peopleByPersonId,
        peopleByUid,
        requireActiveStatus: true,
      });
  const expense = expenseSchema.parse({
    ...common,
    ...computed,
    expenseId: refId,
    version: 1,
    category: row.category,
    tags: row.tags,
    description: row.description,
    expenseDate: importRecordDate(row.date, nowIso),
    pairAllocations: computed.deltas.pairDeltas,
  });
  return { kind: "expense", expense, deltas: computed.deltas };
}
