import { formatMinorUnits } from "@billmates/core";
import type { ExpenseRevision } from "@billmates/schemas";

type Snapshot = ExpenseRevision["after"];

export interface RevisionFieldChange {
  readonly field: string;
  readonly before: string;
  readonly after: string;
  readonly kind: "changed" | "added" | "removed";
}

export interface RevisionParticipantChange {
  readonly personId: string;
  readonly displayName: string;
  readonly kind: "added" | "removed" | "changed";
  readonly paidBefore: number | null;
  readonly paidAfter: number | null;
  readonly shareBefore: number | null;
  readonly shareAfter: number | null;
  readonly currencyBefore: string;
  readonly currencyAfter: string;
}

export interface RevisionItemChange {
  readonly description: string;
  readonly kind: "added" | "removed" | "changed";
  readonly amountBefore: number | null;
  readonly amountAfter: number | null;
  readonly currencyBefore: string;
  readonly currencyAfter: string;
  readonly participantsChanged: boolean;
}

export interface RevisionDiff {
  readonly isInitial: boolean;
  readonly isDelete: boolean;
  readonly changedLabels: readonly string[];
  readonly fields: readonly RevisionFieldChange[];
  readonly participants: readonly RevisionParticipantChange[];
  readonly items: readonly RevisionItemChange[];
  readonly hasAnyChange: boolean;
}

const formatDateValue = (iso: string) => /^(\d{4}-\d{2}-\d{2})/.exec(iso)?.[1] ?? iso;
const formatTags = (tags: readonly string[]) => (tags.length > 0 ? tags.map((t) => `#${t}`).join(", ") : "None");
const asNonNegativeInt = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);

function extractItems(snapshot: Snapshot) {
  const raw = snapshot.splitDetails?.items;
  if (!Array.isArray(raw)) return null;
  return raw.map((entry, idx) => {
    const obj = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    const description =
      typeof obj.description === "string" && obj.description.trim() ? obj.description.trim() : `Item ${idx + 1}`;
    const participantIds = Array.isArray(obj.participantIds)
      ? obj.participantIds.filter((id): id is string => typeof id === "string" && id.length > 0).sort()
      : [];
    return { description, amountMinor: asNonNegativeInt(obj.amountMinor) ?? 0, participantIds };
  });
}

function compareItems(before: Snapshot, after: Snapshot): RevisionItemChange[] {
  const bList = extractItems(before);
  const aList = extractItems(after);
  if (!bList || !aList) return [];
  const changes: RevisionItemChange[] = [];
  const usedA = new Set<number>();
  const usedB = new Set<number>();

  bList.forEach((b, bi) => {
    const ai = aList.findIndex(
      (a, i) => !usedA.has(i) && a.description === b.description && a.amountMinor === b.amountMinor && a.participantIds.join(",") === b.participantIds.join(","),
    );
    if (ai >= 0) { usedA.add(ai); usedB.add(bi); }
  });
  bList.forEach((b, bi) => {
    if (usedB.has(bi)) return;
    const ai = aList.findIndex((a, i) => !usedA.has(i) && a.description === b.description);
    if (ai < 0) return;
    const a = aList[ai]!;
    usedA.add(ai); usedB.add(bi);
    changes.push({
      description: a.description,
      kind: "changed",
      amountBefore: b.amountMinor,
      amountAfter: a.amountMinor,
      currencyBefore: before.currency,
      currencyAfter: after.currency,
      participantsChanged: b.participantIds.join(",") !== a.participantIds.join(","),
    });
  });
  bList.forEach((b, bi) => {
    if (!usedB.has(bi)) changes.push({ description: b.description, kind: "removed", amountBefore: b.amountMinor, amountAfter: null, currencyBefore: before.currency, currencyAfter: after.currency, participantsChanged: false });
  });
  aList.forEach((a, ai) => {
    if (!usedA.has(ai)) changes.push({ description: a.description, kind: "added", amountBefore: null, amountAfter: a.amountMinor, currencyBefore: before.currency, currencyAfter: after.currency, participantsChanged: false });
  });
  return changes;
}

function buildInitialDiff(rev: ExpenseRevision): RevisionDiff {
  const after = rev.after;
  const fields: RevisionFieldChange[] = [
    { field: "Description", before: "", after: after.description, kind: "added" },
    { field: "Amount", before: "", after: formatMinorUnits(after.totalMinor, after.currency), kind: "added" },
  ];
  if (after.expenseDate) fields.push({ field: "Date", before: "", after: formatDateValue(after.expenseDate), kind: "added" });
  if (after.splitMethod) fields.push({ field: "Split method", before: "", after: after.splitMethod, kind: "added" });
  if (after.category) fields.push({ field: "Category", before: "", after: after.category, kind: "added" });
  if (after.tags?.length) fields.push({ field: "Tags", before: "", after: formatTags(after.tags), kind: "added" });
  const participants: RevisionParticipantChange[] = after.participants.map((p) => ({
    personId: p.personId,
    displayName: p.displayName,
    kind: "added",
    paidBefore: null,
    paidAfter: p.paidMinor,
    shareBefore: null,
    shareAfter: p.shareMinor,
    currencyBefore: after.currency,
    currencyAfter: after.currency,
  }));
  return { isInitial: true, isDelete: false, changedLabels: [], fields, participants, items: [], hasAnyChange: fields.length > 0 || participants.length > 0 };
}

function compareParticipants(before: Snapshot, after: Snapshot, currencyChanged: boolean, isDelete: boolean): RevisionParticipantChange[] {
  const beforeMap = new Map(before.participants.map((p) => [p.personId, p]));
  const afterMap = new Map(after.participants.map((p) => [p.personId, p]));
  const out: RevisionParticipantChange[] = [];
  for (const personId of new Set([...beforeMap.keys(), ...afterMap.keys()])) {
    const bp = beforeMap.get(personId);
    const ap = afterMap.get(personId);
    if (!bp && ap) {
      out.push({ personId, displayName: ap.displayName, kind: "added", paidBefore: null, paidAfter: ap.paidMinor, shareBefore: null, shareAfter: ap.shareMinor, currencyBefore: before.currency, currencyAfter: after.currency });
    } else if (bp && !ap) {
      out.push({ personId, displayName: bp.displayName, kind: "removed", paidBefore: bp.paidMinor, paidAfter: null, shareBefore: bp.shareMinor, shareAfter: null, currencyBefore: before.currency, currencyAfter: after.currency });
    } else if (bp && ap && (bp.paidMinor !== ap.paidMinor || bp.shareMinor !== ap.shareMinor || (currencyChanged && (bp.paidMinor > 0 || bp.shareMinor > 0)))) {
      out.push({ personId, displayName: ap.displayName, kind: isDelete ? "removed" : "changed", paidBefore: bp.paidMinor, paidAfter: ap.paidMinor, shareBefore: bp.shareMinor, shareAfter: ap.shareMinor, currencyBefore: before.currency, currencyAfter: after.currency });
    }
  }
  return out;
}

export function computeRevisionDiff(rev: ExpenseRevision): RevisionDiff {
  if (!rev.before) return buildInitialDiff(rev);
  const { before, after } = rev;
  const isDelete = rev.action === "delete";
  const fields: RevisionFieldChange[] = [];
  const changedLabels: string[] = [];

  if (before.description !== after.description) {
    fields.push({ field: "Description", before: before.description, after: after.description, kind: "changed" });
    changedLabels.push("Description");
  }
  const currencyChanged = before.currency !== after.currency;
  if (currencyChanged || before.totalMinor !== after.totalMinor) {
    fields.push({
      field: currencyChanged ? "Amount & currency" : "Amount",
      before: formatMinorUnits(before.totalMinor, before.currency),
      after: formatMinorUnits(after.totalMinor, after.currency),
      kind: isDelete ? "removed" : "changed",
    });
    changedLabels.push(currencyChanged ? "Currency" : "Amount");
  }
  if (before.expenseDate && after.expenseDate) {
    const [bDate, aDate] = [formatDateValue(before.expenseDate), formatDateValue(after.expenseDate)];
    if (bDate !== aDate) {
      fields.push({ field: "Date", before: bDate, after: aDate, kind: "changed" });
      changedLabels.push("Date");
    }
  }
  if (before.splitMethod && after.splitMethod && before.splitMethod !== after.splitMethod) {
    fields.push({ field: "Split method", before: before.splitMethod, after: after.splitMethod, kind: "changed" });
    changedLabels.push("Split");
  }
  if (before.category && after.category && before.category !== after.category) {
    fields.push({ field: "Category", before: before.category, after: after.category, kind: "changed" });
    changedLabels.push("Category");
  }
  if (before.tags && after.tags && [...before.tags].sort().join("\0") !== [...after.tags].sort().join("\0")) {
    fields.push({ field: "Tags", before: formatTags(before.tags), after: formatTags(after.tags), kind: "changed" });
    changedLabels.push("Tags");
  }
  if (before.status && after.status && before.status !== after.status) {
    fields.push({ field: "Status", before: before.status, after: after.status, kind: isDelete ? "removed" : "changed" });
    if (!isDelete) changedLabels.push("Status");
  }
  for (const { key, label } of [
    { key: "discountMinor", label: "Discount" },
    { key: "taxMinor", label: "Tax" },
    { key: "tipMinor", label: "Tip" },
  ] as const) {
    const bVal = asNonNegativeInt(before.splitDetails?.[key]);
    const aVal = asNonNegativeInt(after.splitDetails?.[key]);
    if (bVal !== null && aVal !== null && (bVal !== aVal || (currencyChanged && (bVal > 0 || aVal > 0)))) {
      fields.push({ field: label, before: formatMinorUnits(bVal, before.currency), after: formatMinorUnits(aVal, after.currency), kind: "changed" });
      if (!changedLabels.includes(label)) changedLabels.push(label);
    }
  }

  const participants = compareParticipants(before, after, currencyChanged, isDelete);
  if (participants.length > 0 && !isDelete) changedLabels.push("Participants");
  const items = compareItems(before, after);
  if (items.length > 0 && !changedLabels.includes("Items")) changedLabels.push("Items");

  return { isInitial: false, isDelete, changedLabels, fields, participants, items, hasAnyChange: fields.length > 0 || participants.length > 0 || items.length > 0 };
}
