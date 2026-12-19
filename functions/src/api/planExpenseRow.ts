import { checkImportSplit } from "./checkImportSplit";
import { importJobRowSchema } from "@billmates/schemas";
import type { ImportRowContext } from "./importRowContext";

export function planExpenseRow({
  entry,
  rowIssues,
  fingerprint,
  duplicateOfRowIds,
  validCurrency,
  validAmount,
  resolver,
  previewRows,
  jobRows,
  projectionInputs,
}: ImportRowContext) {
  const idMap = new Map<string, { personId: string; displayName: string }>();
  let hasUnresolved = false;
  const rawIds = new Set<string>();
  for (const p of entry.participants) rawIds.add(p.personId);
  for (const c of entry.contributions) rawIds.add(c.personId);
  for (const e of entry.exactShares) rawIds.add(e.personId);
  for (const e of entry.percentageShares) rawIds.add(e.personId);
  for (const e of entry.weightedShares) rawIds.add(e.personId);
  if (entry.itemized) {
    for (const it of entry.itemized.items) {
      for (const id of it.participantIds) rawIds.add(id);
    }
    for (const e of entry.itemized.adjustmentAllocations?.discount ?? []) {
      rawIds.add(e.personId);
    }
    for (const e of entry.itemized.adjustmentAllocations?.tax ?? []) {
      rawIds.add(e.personId);
    }
    for (const e of entry.itemized.adjustmentAllocations?.tip ?? []) {
      rawIds.add(e.personId);
    }
  }

  for (const rawId of rawIds) {
    const pHint = entry.participants.find((p) => p.personId === rawId)?.displayName;
    const res = resolver.resolve(rawId, pHint);
    if (!res.ok) {
      hasUnresolved = true;
      rowIssues.push({
        code: "unresolved_participant",
        message: res.reason,
        severity: "warning",
      });
    } else {
      idMap.set(rawId, {
        personId: res.personId,
        displayName: res.displayName,
      });
    }
  }

  if (
    new Set([...idMap.values()].map((p) => p.personId)).size !== idMap.size ||
    new Set(entry.participants.map((p) => p.personId)).size !== entry.participants.length
  ) {
    hasUnresolved = true;
    rowIssues.push({
      code: "duplicate_mapping",
      message: "Map each participant to a different member.",
      severity: "warning",
    });
  }
  if (hasUnresolved || entry.participants.length === 0) {
    if (entry.participants.length === 0) {
      rowIssues.push({
        code: "missing_participants",
        message: "Expense row has no participants.",
        severity: "warning",
      });
    }
    previewRows.push({
      rowId: entry.rowId,
      rowNumber: entry.rowNumber,
      kind: "held",
      status: "held",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: entry.category,
      tags: entry.tags,
      currency: validCurrency,
      amountMinor: validAmount,
      splitMethod: entry.splitMethod,
      participants: [],
      netAllocations: [],
      duplicateCandidate: duplicateOfRowIds.length > 0,
      duplicateOfRowIds,
      issues: rowIssues,
    });
    jobRows.push(
      importJobRowSchema.parse({
        rowId: entry.rowId,
        rowNumber: entry.rowNumber,
        sourceId: entry.sourceId,
        sourceRowId: entry.sourceRowId,
        kind: "held",
        planStatus: "held",
        status: "held",
        fingerprint,
        date: entry.date,
        description: entry.description,
        category: entry.category,
        tags: entry.tags,
        currency: validCurrency,
        amountMinor: validAmount,
        splitMethod: null,
        duplicateCandidate: duplicateOfRowIds.length > 0,
        issues: rowIssues,
        resultId: null,
        processedAt: null,
      }),
    );
    return;
  }

  const mappedParticipants = entry.participants.map((p) => {
    const m = idMap.get(p.personId)!;
    return {
      personId: m.personId,
      displayName: m.displayName,
      paidMinor: p.paidMinor,
      shareMinor: p.shareMinor,
    };
  });
  const paidSum = mappedParticipants.reduce((s, p) => s + p.paidMinor, 0);
  const shareSum = mappedParticipants.reduce((s, p) => s + p.shareMinor, 0);
  const resolvedMethod = checkImportSplit(entry, validAmount);
  if (resolvedMethod === "invalid" || paidSum !== validAmount || shareSum !== validAmount) {
    rowIssues.push({
      code: "unbalanced_expense",
      message:
        resolvedMethod === "invalid"
          ? "Contributions or exact shares disagree with participant amounts."
          : `Paid (${paidSum}) or share (${shareSum}) totals do not match amount (${validAmount}).`,
      severity: "error",
    });
    previewRows.push({
      rowId: entry.rowId,
      rowNumber: entry.rowNumber,
      kind: "invalid",
      status: "invalid",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: entry.category,
      tags: entry.tags,
      currency: validCurrency,
      amountMinor: validAmount,
      splitMethod: entry.splitMethod,
      participants: [],
      netAllocations: [],
      duplicateCandidate: duplicateOfRowIds.length > 0,
      duplicateOfRowIds,
      issues: rowIssues,
    });
    jobRows.push(
      importJobRowSchema.parse({
        rowId: entry.rowId,
        rowNumber: entry.rowNumber,
        sourceId: entry.sourceId,
        sourceRowId: entry.sourceRowId,
        kind: "invalid",
        planStatus: "invalid",
        status: "invalid",
        fingerprint,
        date: entry.date,
        description: entry.description,
        category: entry.category,
        tags: entry.tags,
        currency: validCurrency,
        amountMinor: validAmount,
        splitMethod: null,
        duplicateCandidate: duplicateOfRowIds.length > 0,
        issues: rowIssues,
        resultId: null,
        processedAt: null,
      }),
    );
    return;
  }

  if (resolvedMethod === "exact" && entry.splitMethod && entry.splitMethod !== "exact") {
    rowIssues.push({
      code: "preserved_exact_shares",
      message: "Using the exported exact shares because the split details cannot reproduce them.",
      severity: "warning",
    });
  }
  const mappedContributions = mappedParticipants
    .filter((p) => p.paidMinor > 0)
    .map(({ personId, paidMinor }) => ({ personId, paidMinor }));

  const mappedExact = mappedParticipants.map((p) => ({
    personId: p.personId,
    shareMinor: p.shareMinor,
  }));
  const mappedPct = entry.percentageShares.map((s) => ({
    personId: idMap.get(s.personId)?.personId ?? s.personId,
    percent: s.percent,
  }));
  const mappedWt = entry.weightedShares.map((s) => ({
    personId: idMap.get(s.personId)?.personId ?? s.personId,
    weight: s.weight,
  }));
  const mappedItemized = entry.itemized
    ? {
        items: entry.itemized.items.map((it) => ({
          description: it.description,
          amountMinor: it.amountMinor,
          participantIds: it.participantIds.map((id) => idMap.get(id)?.personId ?? id),
        })),
        discountMinor: entry.itemized.discountMinor ?? 0,
        taxMinor: entry.itemized.taxMinor ?? 0,
        tipMinor: entry.itemized.tipMinor ?? 0,
        adjustmentAllocations: entry.itemized.adjustmentAllocations
          ? {
              discount: entry.itemized.adjustmentAllocations.discount?.map((e) => ({
                personId: idMap.get(e.personId)?.personId ?? e.personId,
                shareMinor: e.shareMinor,
              })),
              tax: entry.itemized.adjustmentAllocations.tax?.map((e) => ({
                personId: idMap.get(e.personId)?.personId ?? e.personId,
                shareMinor: e.shareMinor,
              })),
              tip: entry.itemized.adjustmentAllocations.tip?.map((e) => ({
                personId: idMap.get(e.personId)?.personId ?? e.personId,
                shareMinor: e.shareMinor,
              })),
            }
          : undefined,
      }
    : undefined;

  projectionInputs.push({
    status: "ready",
    kind: "expense",
    currency: validCurrency,
    amountMinor: validAmount,
    participants: mappedParticipants,
  });
  previewRows.push({
    rowId: entry.rowId,
    rowNumber: entry.rowNumber,
    kind: "expense",
    status: "ready",
    fingerprint,
    date: entry.date,
    description: entry.description,
    category: entry.category,
    tags: entry.tags,
    currency: validCurrency,
    amountMinor: validAmount,
    splitMethod: resolvedMethod,
    participants: mappedParticipants.map((p) => ({
      personId: p.personId,
      displayName: p.displayName,
      netMinor: p.paidMinor - p.shareMinor,
    })),
    netAllocations: [],
    duplicateCandidate: duplicateOfRowIds.length > 0,
    duplicateOfRowIds,
    issues: rowIssues,
  });
  jobRows.push(
    importJobRowSchema.parse({
      rowId: entry.rowId,
      rowNumber: entry.rowNumber,
      sourceId: entry.sourceId,
      sourceRowId: entry.sourceRowId,
      kind: "expense",
      planStatus: "ready",
      status: "ready",
      fingerprint,
      date: entry.date,
      description: entry.description,
      category: entry.category,
      tags: entry.tags,
      currency: validCurrency,
      amountMinor: validAmount,
      splitMethod: resolvedMethod,
      participants: mappedParticipants,
      participantIds: mappedParticipants.map((p) => p.personId),
      contributions: mappedContributions,
      exactShares: mappedExact,
      percentageShares: mappedPct,
      weightedShares: mappedWt,
      itemized: mappedItemized,
      duplicateCandidate: duplicateOfRowIds.length > 0,
      issues: rowIssues,
      resultId: null,
      processedAt: null,
    }),
  );
}
