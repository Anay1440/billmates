import { logLedgerChange } from "../common/ledgerChanges";
import { canonicalPairKey, computeSettlementDeltas, formatMinorUnits } from "@billmates/core";
import {
  recordSettlementInputSchema,
  recordSettlementResultSchema,
  settlementSchema,
  type NotificationRecord,
  type RecordSettlementResult,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing } from "../common/auth";
import { type ExpenseSource } from "../common/operationsShared";
import { dispatchWebPushNotifications, writeNotificationInTx } from "../triggers/notifications";
import { applyBalanceDeltasInTx, buildInputDigest, buildOperationId } from "../common/helpers";
import { resolveSettlementParties } from "./resolveSettlementParties";
export * from "./deleteSettlement";
export * from "./editSettlement";

export async function executeRecordSettlement(args: {
  actorUid: string;
  rawInput: unknown;
  source: ExpenseSource;
}): Promise<RecordSettlementResult> {
  const parsed = recordSettlementInputSchema.safeParse(args.rawInput);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", parsed.error.issues[0]?.message ?? "Invalid repayment input.");
  }
  const input = parsed.data;
  if (input.scopeType === "group" && !input.groupId) {
    throw new HttpsError("invalid-argument", "Select a group.");
  }

  const inputDigest = buildInputDigest(args.actorUid, "record_settlement", input);
  const operationId = buildOperationId(args.actorUid, input.retryKey);

  const txOutcome = await db.runTransaction(async (tx) => {
    const nowIso = new Date().toISOString();
    const operationRef = db.collection("operations").doc(operationId);
    const userRef = db.collection("users").doc(args.actorUid);
    const groupRef =
      input.scopeType === "group" && input.groupId ? db.collection("groups").doc(input.groupId) : null;

    const standaloneIds =
      input.scopeType === "standalone"
        ? Array.from(new Set([input.fromPersonId, input.toPersonId])).filter((id) => id !== args.actorUid)
        : [];

    const [operationSnap, userSnap, groupSnap, membersSnap, standaloneProfSnaps, standaloneGuestSnaps] =
      await Promise.all([
        tx.get(operationRef),
        tx.get(userRef),
        groupRef ? tx.get(groupRef) : Promise.resolve(null),
        groupRef ? tx.get(groupRef.collection("members")) : Promise.resolve(null),
        standaloneIds.length > 0
          ? Promise.all(standaloneIds.map((id) => tx.get(db.collection("profiles").doc(id))))
          : Promise.resolve([]),
        standaloneIds.length > 0
          ? Promise.all(standaloneIds.map((id) => tx.get(db.collection("guests").doc(id))))
          : Promise.resolve([]),
      ]);

    if (operationSnap.exists) {
      const opData = operationSnap.data() as Record<string, unknown>;
      if (opData.actorUid !== args.actorUid) {
        throw new HttpsError("permission-denied", "Operation key belongs to another account.");
      }
      if (opData.inputDigest !== inputDigest) {
        throw new HttpsError("already-exists", "Retry key was already used with different repayment input.");
      }
      return {
        result: recordSettlementResultSchema.parse({
          ...(opData.result as Record<string, unknown>),
          replayed: true,
        }),
        notifications: [] as NotificationRecord[],
      };
    }

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before recording repayments.");
    }
    const userData = userSnap.data() as Record<string, unknown>;
    assertAccountNotClosing(userData);
    const actorDisplayName = String(userData.displayName ?? "Member");

    const { group, activeMemberUids, peopleByPersonId, peopleByUid, fromPerson, toPerson } =
      resolveSettlementParties({
        args,
        input,
        groupSnap,
        membersSnap,
        actorDisplayName,
        standaloneIds,
        standaloneProfSnaps,
        standaloneGuestSnaps,
      });

    const deltas = computeSettlementDeltas({
      fromPersonId: fromPerson.personId,
      toPersonId: toPerson.personId,
      amountMinor: input.amountMinor,
    });

    const scopeId =
      input.scopeType === "group"
        ? group!.groupId
        : `standalone_${canonicalPairKey(fromPerson.personId, toPerson.personId).pairKey}`;

    const authorizedUids =
      input.scopeType === "group"
        ? Array.from(
            new Set([
              ...activeMemberUids,
              ...(fromPerson.uid ? [fromPerson.uid] : []),
              ...(toPerson.uid ? [toPerson.uid] : []),
            ]),
          )
        : Array.from(
            new Set([...(fromPerson.uid ? [fromPerson.uid] : []), ...(toPerson.uid ? [toPerson.uid] : [])]),
          );
    if (!authorizedUids.includes(args.actorUid)) {
      authorizedUids.push(args.actorUid);
    }

    const otherPartyUid = fromPerson.uid === args.actorUid ? toPerson.uid : fromPerson.uid;
    const otherPartyUserSnap =
      otherPartyUid && otherPartyUid !== args.actorUid
        ? await tx.get(db.collection("users").doc(otherPartyUid))
        : null;

    const updatedBalances = await applyBalanceDeltasInTx({
      tx,
      target: {
        scopeType: input.scopeType,
        groupId: group?.groupId ?? null,
        activeMemberUids,
        peopleByPersonId,
      },
      currency: input.currency,
      deltas,
      nowIso,
    });

    const actorPerson = peopleByUid.get(args.actorUid);
    const actorName = actorPerson?.displayName ?? actorDisplayName;
    const sourceLabel = args.source.channel === "web" ? "Web" : args.source.clientName || "MCP";
    const settlementRef = db.collection("settlements").doc();
    const settlementDate = input.settlementDate ?? nowIso;

    const settlement = settlementSchema.parse({
      settlementId: settlementRef.id,
      scopeId,
      scopeType: input.scopeType,
      groupId: group?.groupId ?? null,
      groupName: group?.name ?? null,
      currency: input.currency,
      fromPersonId: fromPerson.personId,
      fromName: fromPerson.displayName,
      toPersonId: toPerson.personId,
      toName: toPerson.displayName,
      amountMinor: input.amountMinor,
      note: input.note?.trim() || null,
      settlementDate,
      authorizedUids,
      status: "active",
      createdBy: args.actorUid,
      createdByName: actorName,
      sourceChannel: args.source.channel,
      sourceLabel,
      deletedAt: null,
      deletedBy: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    logLedgerChange(tx, settlement);
    tx.set(settlementRef, settlement);
    if (groupRef) {
      tx.update(groupRef, { updatedAt: nowIso });
    }

    // Notify the other party if they have a registered account (respecting guest claim cutoff).
    const notifications: NotificationRecord[] = [];
    if (otherPartyUid && otherPartyUid !== args.actorUid && otherPartyUserSnap) {
      const formattedAmount = formatMinorUnits(input.amountMinor, input.currency);
      const scopeSuffix = group ? ` in ${group.name}` : "";
      const written = writeNotificationInTx({
        tx,
        recipientUserData: otherPartyUserSnap.data() as Record<string, unknown> | undefined,
        payload: {
          recipientUid: otherPartyUid,
          kind: "repayment",
          title: "Repayment recorded",
          body:
            fromPerson.uid === args.actorUid
              ? `${fromPerson.displayName} recorded a ${formattedAmount} repayment to you${scopeSuffix}.`
              : `${toPerson.displayName} recorded that ${fromPerson.displayName} repaid ${formattedAmount}${scopeSuffix}.`,
          scopeId,
          relatedId: settlement.settlementId,
          eventOccurredAt: nowIso,
        },
        nowIso,
      });
      if (written) notifications.push(written);
    }

    const scopeText = group ? group.name : "Outside groups";
    const receiptText = `Recorded repayment · ${scopeText} · ${fromPerson.displayName} paid ${toPerson.displayName} ${formatMinorUnits(input.amountMinor, input.currency)}.`;

    const result = recordSettlementResultSchema.parse({
      operationId,
      replayed: false,
      settlement,
      balances: updatedBalances,
      receiptText,
    });

    tx.set(operationRef, {
      operationId,
      opKind: "record_settlement",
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

    return { result, notifications };
  });

  if (txOutcome.notifications.length > 0) {
    await dispatchWebPushNotifications(txOutcome.notifications);
  }
  return txOutcome.result;
}
