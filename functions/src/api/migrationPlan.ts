import { detectImportFormat, type CurrencyCode, type ProjectedBalanceInputRow } from "@billmates/core";
import type { GroupMember, GroupSummary, ImportJobRow, ImportPreviewRow } from "@billmates/schemas";
import {
  groupMemberSchema,
  groupSummarySchema,
  type ConcreteImportFormat,
  type ImportIssue,
  type ImportPreviewInput,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { createHash, randomUUID } from "node:crypto";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import { assertAccountNotClosing } from "../common/auth";
import {
  buildPersonResolver,
  loadExistingGroupImportKeys,
  summarizePreview,
  type InternalImportPlan,
} from "../common/migrationHelpers";
import { normalizeImportEntries } from "./normalizeImportEntries";
import { planExpenseRow } from "./planExpenseRow";
import { planImportedNet } from "./planImportedNet";
import { planRepayment } from "./planRepayment";
import { planSplitwiseImport } from "./planSplitwiseImport";
import { validateImportEntry } from "./validateImportEntry";

export async function buildImportPlan(args: { actorUid: string; input: ImportPreviewInput }): Promise<{
  group: GroupSummary;
  members: GroupMember[];
  plan: InternalImportPlan;
}> {
  const groupRef = db.collection("groups").doc(args.input.groupId);
  const [userSnap, groupSnap] = await Promise.all([
    db.collection("users").doc(args.actorUid).get(),
    groupRef.get(),
  ]);

  if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
    throw new HttpsError("failed-precondition", "Complete onboarding before importing data.");
  }
  assertAccountNotClosing(userSnap.data() as Record<string, unknown>);

  if (!groupSnap.exists) {
    throw new HttpsError("not-found", "Group not found.");
  }
  const group = groupSummarySchema.parse({
    ...groupSnap.data(),
    groupId: groupSnap.id,
  });
  if (!getActiveMemberUids(group).includes(args.actorUid)) {
    throw new HttpsError("permission-denied", "Only active group members can import into this group.");
  }

  const [membersSnap, existingKeys] = await Promise.all([
    groupRef.collection("members").get(),
    loadExistingGroupImportKeys(args.input.groupId),
  ]);
  const members = membersSnap.docs.map((doc) => groupMemberSchema.parse(doc.data()));

  const detectedFormat: ConcreteImportFormat | null =
    args.input.format === "auto" ? detectImportFormat(args.input.content) : args.input.format;
  if (!detectedFormat) {
    throw new HttpsError(
      "invalid-argument",
      "Could not detect import format. Supply a BillMates JSON, BillMates CSV, or Splitwise CSV file.",
    );
  }

  let importId =
    args.input.importId ??
    `imp_v2_${createHash("sha256").update(`${args.actorUid}:${group.groupId}:${args.input.content}`).digest("hex").slice(0, 20)}`;

  if (!args.input.importId && (await db.collection("importActivity").doc(importId).get()).data()?.undoneAt) {
    importId = "imp_" + randomUUID();
  }
  const topIssues: ImportIssue[] = [];
  if (group.archived) {
    topIssues.push({
      code: "group_archived",
      message: "This group is archived and read-only. Unarchive before committing this import.",
      severity: "warning",
    });
  }

  if (detectedFormat === "splitwise_csv") {
    return planSplitwiseImport({ args, members, existingKeys, importId, group, topIssues });
  }

  // BillMates JSON or BillMates CSV
  const { sourcePeople, normalizedEntries } = normalizeImportEntries(args, detectedFormat);

  const resolver = buildPersonResolver({
    members,
    participantMappings: args.input.participantMappings,
    sourcePeople,
  });

  const previewRows: ImportPreviewRow[] = [];
  const jobRows: ImportJobRow[] = [];
  const projectionInputs: ProjectedBalanceInputRow[] = [];
  const seenFingerprints = new Map<string, string>();

  for (const entry of normalizedEntries) {
    const validated = validateImportEntry({ entry, seenFingerprints, existingKeys, previewRows, jobRows });
    if (!validated) continue;
    const { fingerprint, duplicateOfRowIds, rowIssues } = validated;

    const validCurrency = entry.currency as CurrencyCode;
    const validAmount = entry.amountMinor!;
    const context = {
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
      importId,
    };
    if (entry.recordType === "repayment") {
      planRepayment(context);
      continue;
    }

    // Imported net expense round-trip
    if (entry.splitMethod === "imported_net" && entry.importedNetAllocations) {
      planImportedNet(context);
      continue;
    }

    // Standard BillMates expense round-trip
    planExpenseRow(context);
    continue;
  }

  const preview = summarizePreview({
    format: detectedFormat,
    groupId: group.groupId,
    importId,
    columns: [],
    detectedMapping: { netColumns: [], ignoredColumns: [] },
    unresolvedParticipants: resolver.getUnresolved(),
    previewRows,
    projectionInputs,
    people: members.map((m) => ({
      personId: m.personId,
      displayName: m.displayName,
    })),
    issues: topIssues,
  });

  return {
    group,
    members,
    plan: {
      preview,
      jobRows,
      pendingGuests: resolver.getPendingGuests(),
    },
  };
}
