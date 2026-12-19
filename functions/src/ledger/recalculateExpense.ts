import { computeLedgerTransitionDeltas, type CurrencyCode } from "@billmates/core";
import type { EditExpenseInput, ExpenseRecord } from "@billmates/schemas";
import { type BalanceRecord } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { deltasFromExpenseRecord, type ExpenseSource } from "../common/operationsShared";
import { assertStandalonePayerRule } from "../common/standalonePeople";
import {
  applyBalanceDeltasInTx,
  computeExpenseFromSpec,
  type BalanceScopeTarget,
  type LedgerPerson,
} from "../common/helpers";

export async function recalculateExpense({
  existing,
  hasFinancialInput,
  input,
  args,
  actorDisplayName,
  actorPersonId,
  peopleByPersonId,
  peopleByUid,
  activeMemberUids,
  tx,
  nowIso,
}: {
  existing: ExpenseRecord;
  hasFinancialInput: boolean;
  input: EditExpenseInput;
  args: { actorUid: string; rawInput: unknown; source: ExpenseSource };
  actorDisplayName: string;
  actorPersonId: string;
  peopleByPersonId: Map<string, LedgerPerson>;
  peopleByUid: Map<string, LedgerPerson>;
  activeMemberUids: string[];
  tx: FirebaseFirestore.Transaction;
  nowIso: string;
}) {
  let nextTotalMinor = existing.totalMinor;
  let nextCurrency = existing.currency;
  let nextSplitMethod = existing.splitMethod;
  let nextParticipants = existing.participants;
  let nextParticipantIds = existing.participantIds;
  let nextPairAllocations = existing.pairAllocations;
  let nextSplitDetails = existing.splitDetails ?? {};
  let updatedBalances: BalanceRecord[] = [];

  if (existing.splitMethod === "imported_net" && hasFinancialInput) {
    throw new HttpsError(
      "failed-precondition",
      "Imported net entries preserve unknown payer/share details and cannot be edited financially. Delete or undo and reimport instead.",
    );
  }

  if (hasFinancialInput) {
    if (existing.scopeType === "personal") {
      nextTotalMinor = input.amountMinor ?? existing.totalMinor;
      nextCurrency = (input.currency ?? existing.currency) as CurrencyCode;
      nextParticipants = [
        {
          personId: args.actorUid,
          displayName: actorDisplayName,
          paidMinor: nextTotalMinor,
          shareMinor: nextTotalMinor,
        },
      ];
      nextParticipantIds = [args.actorUid];
      nextPairAllocations = [];
    } else {
      const rawEffectiveMethod = input.splitMethod ?? existing.splitMethod;
      if (rawEffectiveMethod === "imported_net") {
        throw new HttpsError("failed-precondition", "Imported net entries cannot be edited financially.");
      }
      const effectiveMethod = rawEffectiveMethod;
      const effectiveAmount = input.amountMinor ?? existing.totalMinor;
      nextCurrency = (input.currency ?? existing.currency) as CurrencyCode;

      const existingPayers = existing.participants
        .filter((p) => p.paidMinor > 0)
        .map((p) => ({ personId: p.personId, paidMinor: p.paidMinor }));

      if (
        existingPayers.length > 1 &&
        input.amountMinor !== undefined &&
        input.amountMinor !== existing.totalMinor &&
        input.payerId === undefined &&
        input.contributions === undefined
      ) {
        throw new HttpsError(
          "invalid-argument",
          "Provide updated contributions when changing a multi-payer total.",
        );
      }
      // A single payer covers the newly computed total, including totals derived from items.
      const defaultContributions =
        input.contributions === undefined &&
        input.payerId === undefined &&
        (input.amountMinor === undefined || input.amountMinor === existing.totalMinor) &&
        existingPayers.length > 1
          ? existingPayers
          : undefined;

      const savedShares = existing.splitDetails?.participantIds;
      const equalParticipants =
        existing.splitMethod === "equal" &&
        Array.isArray(savedShares) &&
        savedShares.every((id) => typeof id === "string")
          ? savedShares
          : existing.participantIds;
      const computed = computeExpenseFromSpec({
        spec: {
          splitMethod: effectiveMethod,
          amountMinor: effectiveMethod === "itemized" ? input.amountMinor : effectiveAmount,
          payerId: input.payerId,
          contributions: input.contributions ?? defaultContributions,
          participantIds:
            input.participantIds ?? (effectiveMethod === "equal" ? equalParticipants : undefined),
          exactShares:
            input.exactShares ??
            (effectiveMethod === "exact"
              ? existing.participants.map((p) => ({
                  personId: p.personId,
                  shareMinor: p.shareMinor,
                }))
              : undefined),
          percentageShares: input.percentageShares,
          weightedShares: input.weightedShares,
          itemized: input.itemized,
        },
        defaultPayerPersonId: existingPayers[0]?.personId ?? actorPersonId,
        peopleByPersonId,
        peopleByUid,
        requireActiveStatus: existing.scopeType === "group",
      });

      if (existing.scopeType === "standalone") {
        assertStandalonePayerRule({
          actorPersonId,
          participantIds: computed.participantIds,
          participants: computed.participants,
        });
      }
      const prevDeltas = deltasFromExpenseRecord(existing);
      const transitionDeltas =
        nextCurrency === existing.currency
          ? computeLedgerTransitionDeltas(prevDeltas, computed.deltas)
          : null;

      const balanceTarget: BalanceScopeTarget = {
        scopeType: existing.scopeType,
        groupId: existing.groupId,
        activeMemberUids,
        peopleByPersonId,
      };

      if (transitionDeltas) {
        updatedBalances = await applyBalanceDeltasInTx({
          tx,
          target: balanceTarget,
          currency: nextCurrency,
          deltas: transitionDeltas,
          nowIso,
        });
      } else {
        // Firestore requires reads for both currencies before any balance writes.
        const deferredWrites: Array<() => void> = [];
        // Currency changed: reverse old currency, apply new currency.
        await applyBalanceDeltasInTx({
          deferredWrites,
          tx,
          target: balanceTarget,
          currency: existing.currency,
          deltas: computeLedgerTransitionDeltas(prevDeltas, null),
          nowIso,
        });
        updatedBalances = await applyBalanceDeltasInTx({
          deferredWrites,
          tx,
          target: balanceTarget,
          currency: nextCurrency,
          deltas: computed.deltas,
          nowIso,
        });
        for (const write of deferredWrites) write();
      }

      nextTotalMinor = computed.totalMinor;
      nextSplitMethod = computed.splitMethod;
      nextParticipants = computed.participants;
      nextParticipantIds = computed.participantIds;
      nextPairAllocations = [...computed.deltas.pairDeltas];
      nextSplitDetails = computed.splitDetails;
    }
  }
  return {
    nextTotalMinor,
    nextCurrency,
    nextSplitMethod,
    nextParticipants,
    nextParticipantIds,
    nextPairAllocations,
    nextSplitDetails,
    updatedBalances,
  };
}
