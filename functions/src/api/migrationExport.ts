import { isPersonalGroupId, serializeSplitwiseCsv } from "@billmates/core";
import type {
  BillMatesExportExpense,
  BillMatesExportGroup,
  BillMatesExportSettlement,
  ExpenseRecord,
  GroupSummary,
} from "@billmates/schemas";
import {
  billMatesExportExpenseSchema,
  billMatesExportGroupSchema,
  billMatesExportSchema,
  billMatesExportSettlementSchema,
  expenseSchema,
  exportAccountDataInputSchema,
  exportAccountDataResultSchema,
  groupMemberSchema,
  groupSummarySchema,
  settlementSchema,
  type SettlementRecord,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import { assertAccountNotClosing, parseInput } from "../common/auth";
import { exportLedgerCsv } from "./exportLedgerCsv";

export async function executeExportAccountData(args: { actorUid: string; rawInput: unknown }) {
  const input = parseInput(exportAccountDataInputSchema, args.rawInput);
  if (input.format === "splitwise_csv" && isPersonalGroupId(input.groupId)) {
    throw new HttpsError("invalid-argument", "Choose a shared group for Splitwise CSV.");
  }
  const userSnap = await db.collection("users").doc(args.actorUid).get();
  if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
    throw new HttpsError("failed-precondition", "Complete onboarding before exporting data.");
  }
  assertAccountNotClosing(userSnap.data() as Record<string, unknown>);

  const groupSummaries: GroupSummary[] = [];
  if (input.groupId) {
    const groupSnap = await db.collection("groups").doc(input.groupId).get();
    if (!groupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    const group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    if (!group.memberUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "You are not a member of this group.");
    }
    groupSummaries.push(group);
  } else {
    const groupsSnap = await db
      .collection("groups")
      .where("memberUids", "array-contains", args.actorUid)
      .orderBy("updatedAt", "desc")
      .get();
    for (const gDoc of groupsSnap.docs) {
      groupSummaries.push(groupSummarySchema.parse({ ...gDoc.data(), groupId: gDoc.id }));
    }
  }

  const exportGroups: BillMatesExportGroup[] = [];
  const expenseById = new Map<string, ExpenseRecord>();
  const settlementById = new Map<string, SettlementRecord>();

  await Promise.all(
    groupSummaries.map(async (group) => {
      const isActive = getActiveMemberUids(group).includes(args.actorUid);
      const [membersSnap, expSnap, setSnap] = await Promise.all([
        db.collection("groups").doc(group.groupId).collection("members").orderBy("joinedAt", "asc").get(),
        isActive
          ? db.collection("expenses").where("groupId", "==", group.groupId).orderBy("createdAt", "desc").get()
          : db
              .collection("expenses")
              .where("authorizedUids", "array-contains", args.actorUid)
              .where("groupId", "==", group.groupId)
              .orderBy("createdAt", "desc")
              .get(),
        isActive
          ? db
              .collection("settlements")
              .where("groupId", "==", group.groupId)
              .orderBy("createdAt", "desc")
              .get()
          : db
              .collection("settlements")
              .where("authorizedUids", "array-contains", args.actorUid)
              .where("groupId", "==", group.groupId)
              .orderBy("createdAt", "desc")
              .get(),
      ]);

      const parsedMembers = membersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
      exportGroups.push(
        billMatesExportGroupSchema.parse({
          groupId: group.groupId,
          name: group.name,
          defaultCurrency: group.defaultCurrency,
          simplifyDebts: group.simplifyDebts,
          archived: group.archived,
          members: parsedMembers.map((m) => ({
            personId: m.personId,
            kind: m.kind,
            displayName: m.displayName,
            username: m.username,
            status: m.status,
          })),
        }),
      );

      for (const docSnap of expSnap.docs) {
        const parsed = expenseSchema.safeParse(docSnap.data());
        if (!parsed.success && input.format === "splitwise_csv") {
          throw new HttpsError("failed-precondition", "An expense could not be exported.");
        }
        if (parsed.success) expenseById.set(parsed.data.expenseId, parsed.data);
      }
      for (const docSnap of setSnap.docs) {
        const parsed = settlementSchema.safeParse(docSnap.data());
        if (!parsed.success && input.format === "splitwise_csv") {
          throw new HttpsError("failed-precondition", "A repayment could not be exported.");
        }
        if (parsed.success) settlementById.set(parsed.data.settlementId, parsed.data);
      }
    }),
  );

  if (input.format === "splitwise_csv") {
    const expenses = [...expenseById.values()].filter(e => e.status === "active");
    const settlements = [...settlementById.values()].filter(s => s.status === "active");
    // Former members can only export participants from their visible records.
    const members = getActiveMemberUids(groupSummaries[0]!).includes(args.actorUid)
      ? exportGroups[0]!.members
      : [];
    return exportAccountDataResultSchema.parse({
      format: input.format,
      fileName: `billmates-group-${input.groupId}-splitwise.csv`,
      contentType: "text/csv;charset=utf-8",
      content: serializeSplitwiseCsv(members, expenses, settlements),
      counts: { groups: 1, expenses: expenses.length, settlements: settlements.length },
    });
  }

  if (!input.groupId) {
    const [personalOrStandaloneExpSnap, standaloneSetSnap] = await Promise.all([
      db
        .collection("expenses")
        .where("authorizedUids", "array-contains", args.actorUid)
        .orderBy("createdAt", "desc")
        .get(),
      db
        .collection("settlements")
        .where("authorizedUids", "array-contains", args.actorUid)
        .orderBy("createdAt", "desc")
        .get(),
    ]);
    for (const docSnap of personalOrStandaloneExpSnap.docs) {
      const parsed = expenseSchema.safeParse(docSnap.data());
      if (parsed.success && !expenseById.has(parsed.data.expenseId)) {
        expenseById.set(parsed.data.expenseId, parsed.data);
      }
    }
    for (const docSnap of standaloneSetSnap.docs) {
      const parsed = settlementSchema.safeParse(docSnap.data());
      if (parsed.success && !settlementById.has(parsed.data.settlementId)) {
        settlementById.set(parsed.data.settlementId, parsed.data);
      }
    }
  }

  const expenses: BillMatesExportExpense[] = Array.from(expenseById.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((e) =>
      billMatesExportExpenseSchema.parse({
        sourceId: e.importSource?.sourceId ?? e.expenseId,
        expenseId: e.expenseId,
        groupId: e.groupId,
        groupName: e.groupName,
        scopeId: e.scopeId,
        scopeType: e.scopeType,
        description: e.description,
        currency: e.currency,
        totalMinor: e.totalMinor,
        splitMethod: e.splitMethod,
        category: e.category,
        tags: e.tags,
        splitDetails: e.splitDetails,
        participants: e.participants,
        participantIds: e.participantIds,
        pairAllocations: e.pairAllocations,
        importedNet: e.importedNet,
        importSource: e.importSource,
        expenseDate: e.expenseDate,
        createdBy: e.createdBy,
        createdByName: e.createdByName,
        sourceChannel: e.sourceChannel,
        sourceLabel: e.sourceLabel,
        status: e.status,
        version: e.version,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
      }),
    );

  const settlements: BillMatesExportSettlement[] = Array.from(settlementById.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((s) =>
      billMatesExportSettlementSchema.parse({
        sourceId: s.importSource?.sourceId ?? s.settlementId,
        settlementId: s.settlementId,
        groupId: s.groupId,
        groupName: s.groupName,
        scopeId: s.scopeId,
        scopeType: s.scopeType,
        currency: s.currency,
        fromPersonId: s.fromPersonId,
        fromName: s.fromName,
        toPersonId: s.toPersonId,
        toName: s.toName,
        amountMinor: s.amountMinor,
        note: s.note,
        settlementDate: s.settlementDate,
        importSource: s.importSource,
        createdBy: s.createdBy,
        createdByName: s.createdByName,
        sourceChannel: s.sourceChannel,
        sourceLabel: s.sourceLabel,
        status: s.status,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      }),
    );

  const exportedAt = new Date().toISOString();
  const baseName = input.groupId
    ? `billmates-group-${input.groupId}`
    : `billmates-export-${exportedAt.slice(0, 10)}`;

  if (input.format === "csv") {
    return exportLedgerCsv({ expenses, settlements, baseName, exportGroups });
  }

  const payload = billMatesExportSchema.parse({
    format: "billmates-export",
    version: 1,
    exportedAt,
    groups: exportGroups,
    expenses,
    settlements,
  });

  return exportAccountDataResultSchema.parse({
    format: "json",
    fileName: `${baseName}.json`,
    contentType: "application/json;charset=utf-8",
    content: JSON.stringify(payload, null, 2),
    counts: {
      groups: exportGroups.length,
      expenses: expenses.length,
      settlements: settlements.length,
    },
  });
}
