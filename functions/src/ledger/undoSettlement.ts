import { logLedgerChange } from "../common/ledgerChanges";
import { notifyRepaymentChange } from "../common/ledgerNotifications";
import type { Notify } from "../common/notify";
import { loadStandalonePeople } from "../common/standalonePeople";
import { computeLedgerTransitionDeltas, computeSettlementDeltas, formatMinorUnits } from "@billmates/core";
import {
  groupMemberSchema,
  groupSummarySchema,
  settlementSchema,
  undoOperationResultSchema,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import { buildPeopleMapsFromMembers, type ExpenseSource } from "../common/operationsShared";
import { buildApprovalParamsDigest, markMcpApprovalConsumed, verifyMcpApprovalInTx } from "../common/approvals";
import { applyBalanceDeltasInTx, type LedgerPerson } from "../common/helpers";

export async function undoSettlement({
  targetId,
  tx,
  notify,
  args,
  input,
  nowIso,
  undoOperationId,
  targetOpRef,
  undoOpRef,
  undoRetryKey,
  undoInputDigest,
  sourceLabel,
}: {
  targetId: string;
  tx: FirebaseFirestore.Transaction;
  notify: Notify;
  args: { actorUid: string; rawInput: unknown; source: ExpenseSource; approvalId?: string };
  input: { operationId: string; retryKey?: string | undefined };
  nowIso: string;
  undoOperationId: string;
  targetOpRef: FirebaseFirestore.DocumentReference;
  undoOpRef: FirebaseFirestore.DocumentReference;
  undoRetryKey: string;
  undoInputDigest: string;
  sourceLabel: string;
}) {
  const settlementRef = db.collection("settlements").doc(targetId);
  const settlementSnap = await tx.get(settlementRef);
  if (!settlementSnap.exists) {
    throw new HttpsError("not-found", "Settlement not found.");
  }
  const settlement = settlementSchema.parse(settlementSnap.data());
  if (settlement.status !== "active") {
    throw new HttpsError("failed-precondition", "This repayment has already been undone.");
  }

  if ((settlement.version ?? 1) !== 1) {
    throw new HttpsError("failed-precondition", "Cannot undo an edited repayment.");
  }

  let activeMemberUids: string[] = [args.actorUid];
  const peopleByPersonId = new Map<string, LedgerPerson>();
  if (settlement.scopeType === "group" && settlement.groupId) {
    const groupRef = db.collection("groups").doc(settlement.groupId);
    const [groupSnap, membersSnap] = await Promise.all([
      tx.get(groupRef),
      tx.get(groupRef.collection("members")),
    ]);
    if (!groupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    const group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }
    activeMemberUids = getActiveMemberUids(group);
    if (!activeMemberUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "You no longer have active access to this group.");
    }
    const maps = buildPeopleMapsFromMembers(membersSnap.docs.map((d) => groupMemberSchema.parse(d.data())));
    maps.peopleByPersonId.forEach((v, k) => peopleByPersonId.set(k, v));
  } else {
    await loadStandalonePeople(tx, peopleByPersonId, [
      { personId: settlement.fromPersonId, displayName: settlement.fromName },
      { personId: settlement.toPersonId, displayName: settlement.toName },
    ]);
  }

  let approvalRefToConsume: FirebaseFirestore.DocumentReference | null = null;
  if (args.source.channel === "mcp") {
    if (!args.approvalId || !args.source.grantId) {
      throw new HttpsError(
        "permission-denied",
        "Explicit user approval in BillMates is required before undoing a repayment via MCP.",
      );
    }
    approvalRefToConsume = await verifyMcpApprovalInTx({
      tx,
      approvalId: args.approvalId,
      uid: args.actorUid,
      grantId: args.source.grantId,
      action: "undo",
      targetId: input.operationId,
      expectedVersion: null,
      paramsDigest: buildApprovalParamsDigest({
        operationId: input.operationId,
      }),
    });
  }

  await notifyRepaymentChange({
    notify, action: "undo", settlement, peopleByPersonId, actorUid: args.actorUid, nowIso,
  });
  const reverseDeltas = computeLedgerTransitionDeltas(
    computeSettlementDeltas({
      fromPersonId: settlement.fromPersonId,
      toPersonId: settlement.toPersonId,
      amountMinor: settlement.amountMinor,
    }),
    null,
  );

  await applyBalanceDeltasInTx({
    tx,
    target: {
      scopeType: settlement.scopeType,
      groupId: settlement.groupId,
      activeMemberUids,
      peopleByPersonId,
    },
    currency: settlement.currency,
    deltas: reverseDeltas,
    nowIso,
  });

  if (approvalRefToConsume) {
    markMcpApprovalConsumed(tx, approvalRefToConsume, nowIso);
  }

  logLedgerChange(tx, settlement);
  tx.update(settlementRef, {
    version: 2,
    status: "deleted",
    deletedAt: nowIso,
    deletedBy: args.actorUid,
    updatedAt: nowIso,
  });
  if (settlement.groupId) {
    tx.update(db.collection("groups").doc(settlement.groupId), {
      updatedAt: nowIso,
    });
  }

  const receiptText = `Undid repayment · ${settlement.fromName} to ${settlement.toName} (${formatMinorUnits(settlement.amountMinor, settlement.currency)}).`;
  const result = undoOperationResultSchema.parse({
    operationId: undoOperationId,
    undoneOperationId: input.operationId,
    targetType: "settlement",
    targetId: settlement.settlementId,
    replayed: false,
    receiptText,
  });

  tx.update(targetOpRef, {
    undoneByOperationId: undoOperationId,
    undoResult: result,
  });
  tx.set(undoOpRef, {
    operationId: undoOperationId,
    opKind: "undo",
    actorUid: args.actorUid,
    retryKey: undoRetryKey,
    inputDigest: undoInputDigest,
    status: "applied",
    targetType: "settlement",
    targetId: settlement.settlementId,
    sourceChannel: args.source.channel,
    sourceLabel,
    result,
    createdAt: nowIso,
  });

  return result;
}
