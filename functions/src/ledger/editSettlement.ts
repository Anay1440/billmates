import { logLedgerChange } from "../common/ledgerChanges";
import { notifyRepaymentChange } from "../common/ledgerNotifications";
import { runNotifyingTransaction } from "../common/notify";
import { loadStandalonePeople } from "../common/standalonePeople";
import { computeLedgerTransitionDeltas, computeSettlementDeltas, formatMinorUnits } from "@billmates/core";
import {
  editSettlementInputSchema,
  groupMemberSchema,
  groupSummarySchema,
  recordSettlementResultSchema,
  settlementSchema,
  type BalanceRecord,
  type RecordSettlementResult,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing } from "../common/auth";
import { getActiveMemberUids } from "../common/members";
import { buildPeopleMapsFromMembers, type ExpenseSource } from "../common/operationsShared";
import { applyBalanceDeltasInTx, buildInputDigest, buildOperationId, type LedgerPerson } from "../common/helpers";

export async function executeEditSettlement(args: {
  actorUid: string;
  rawInput: unknown;
  source: ExpenseSource;
}): Promise<RecordSettlementResult> {
  const input = editSettlementInputSchema.parse(args.rawInput);
  const inputDigest = buildInputDigest(args.actorUid, "edit_settlement", input);
  const operationId = buildOperationId(args.actorUid, input.retryKey);
  const sourceLabel = args.source.channel === "mcp" ? args.source.clientName || "MCP" : "Web";

  return runNotifyingTransaction(async (tx, notify) => {
    const operationRef = db.collection("operations").doc(operationId);
    const userRef = db.collection("users").doc(args.actorUid);
    const [existingOpSnap, userSnap] = await Promise.all([tx.get(operationRef), tx.get(userRef)]);
    if (existingOpSnap.exists) {
      const existingOp = existingOpSnap.data()!;
      if (existingOp.inputDigest !== inputDigest) {
        throw new HttpsError(
          "already-exists",
          "This retry key was already used for a different repayment update.",
        );
      }
      return recordSettlementResultSchema.parse({
        ...existingOp.result,
        replayed: true,
      });
    }

    assertAccountNotClosing(userSnap.data());

    const settlementRef = db.collection("settlements").doc(input.settlementId);
    const settlementSnap = await tx.get(settlementRef);
    if (!settlementSnap.exists) {
      throw new HttpsError("not-found", "Repayment not found.");
    }
    const settlement = settlementSchema.parse(settlementSnap.data());
    if (settlement.status !== "active") {
      throw new HttpsError("failed-precondition", "Deleted repayments cannot be edited.");
    }

    let activeMemberUids: string[] = settlement.authorizedUids;
    const peopleByPersonId = new Map<string, LedgerPerson>();
    let scopeText = "Outside groups";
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
      scopeText = group.name;
      const maps = buildPeopleMapsFromMembers(membersSnap.docs.map((d) => groupMemberSchema.parse(d.data())));
      if (
        ![settlement.fromPersonId, settlement.toPersonId].some(
          (id) => maps.peopleByPersonId.get(id)?.uid === args.actorUid,
        )
      ) {
        throw new HttpsError("permission-denied", "Only the payer or recipient can change a repayment.");
      }
      maps.peopleByPersonId.forEach((v, k) => peopleByPersonId.set(k, v));
    } else {
      if (!settlement.authorizedUids.includes(args.actorUid)) {
        throw new HttpsError("permission-denied", "You do not have access to this repayment.");
      }
      await loadStandalonePeople(tx, peopleByPersonId, [
        { personId: settlement.fromPersonId, displayName: settlement.fromName },
        { personId: settlement.toPersonId, displayName: settlement.toName },
      ]);
    }

    const nextAmountMinor = input.amountMinor ?? settlement.amountMinor;
    const nextNote = input.note === undefined ? settlement.note : input.note || null;
    if ((settlement.version ?? 1) !== input.expectedVersion) {
      throw new HttpsError("failed-precondition", "This repayment changed. Reopen it to review the latest amount.");
    }
    const nowIso = new Date().toISOString();

    const updatedSettlement = settlementSchema.parse({
      ...settlement,
      version: input.expectedVersion + 1,
      amountMinor: nextAmountMinor,
      note: nextNote,
      updatedAt: nowIso,
    });

    await notifyRepaymentChange({
      notify, action: "edit", settlement: updatedSettlement, peopleByPersonId, actorUid: args.actorUid, nowIso,
    });
    let updatedBalances: BalanceRecord[] = [];
    if (nextAmountMinor !== settlement.amountMinor) {
      const transitionDeltas = computeLedgerTransitionDeltas(
        computeSettlementDeltas({
          fromPersonId: settlement.fromPersonId,
          toPersonId: settlement.toPersonId,
          amountMinor: settlement.amountMinor,
        }),
        computeSettlementDeltas({
          fromPersonId: settlement.fromPersonId,
          toPersonId: settlement.toPersonId,
          amountMinor: nextAmountMinor,
        }),
      );
      updatedBalances = await applyBalanceDeltasInTx({
        tx,
        target: {
          scopeType: settlement.scopeType,
          groupId: settlement.groupId,
          activeMemberUids,
          peopleByPersonId,
        },
        currency: settlement.currency,
        deltas: transitionDeltas,
        nowIso,
      });
    }

    logLedgerChange(tx, updatedSettlement);
    tx.update(settlementRef, {
      version: input.expectedVersion + 1,
      amountMinor: nextAmountMinor,
      note: nextNote,
      updatedAt: nowIso,
    });
    if (settlement.groupId) {
      tx.update(db.collection("groups").doc(settlement.groupId), {
        updatedAt: nowIso,
      });
    }

    const receiptText = `Updated repayment · ${scopeText} · ${settlement.fromName} paid ${settlement.toName} ${formatMinorUnits(nextAmountMinor, settlement.currency)}.`;
    const result = recordSettlementResultSchema.parse({
      operationId,
      replayed: false,
      settlement: updatedSettlement,
      balances: updatedBalances,
      receiptText,
    });

    tx.set(operationRef, {
      operationId,
      opKind: "edit_settlement",
      actorUid: args.actorUid,
      retryKey: input.retryKey,
      inputDigest,
      status: "applied",
      targetType: "settlement",
      targetId: settlement.settlementId,
      sourceChannel: args.source.channel,
      sourceLabel,
      result,
      createdAt: nowIso,
    });

    return result;
  });
}
