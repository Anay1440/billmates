import { assertBalancedDeltas } from "@billmates/core";
import type { Transaction } from "firebase-admin/firestore";
import type { ComputedLedgerDeltas, CurrencyCode } from "@billmates/core";
import {
  balanceRecordSchema,
  pairBalanceRecordSchema,
  type BalanceRecord,
  type PairBalanceRecord,
} from "@billmates/schemas";
import { db } from "../admin";
import type { LedgerPerson } from "./expenseMath";

// Only a missing document means zero. An invalid stored amount must never
// silently turn into a new starting balance.
function storedAmount(data: FirebaseFirestore.DocumentData | undefined, field: "netMinor" | "amountMinor") {
  if (!data) return 0;
  const amount: unknown = data[field];
  if (typeof amount !== "number" || !Number.isSafeInteger(amount)) throw new RangeError("Invalid stored balance");
  return amount;
}

export interface BalanceScopeTarget {
  readonly scopeType: "group" | "standalone" | "personal";
  readonly groupId: string | null;
  readonly activeMemberUids: readonly string[];
  readonly peopleByPersonId: ReadonlyMap<string, LedgerPerson>;
}

/**
 * Read current balance docs and write net + bilateral updates inside an active Firestore transaction.
 * Supports group and standalone scopes uniformly while preserving departure visibility rules.
 */
export async function applyBalanceDeltasInTx(args: {
  tx: Transaction;
  target: BalanceScopeTarget;
  currency: CurrencyCode;
  deltas: ComputedLedgerDeltas;
  nowIso: string;
  deferredWrites?: Array<() => void>;
}): Promise<BalanceRecord[]> {
  const { tx, target, currency, deltas, nowIso } = args;
  assertBalancedDeltas(deltas);
  const write = (fn: () => void) => (args.deferredWrites ? args.deferredWrites.push(fn) : fn());
  if (target.scopeType === "personal") {
    return [];
  }

  if (target.scopeType === "group") {
    const groupId = target.groupId!;
    const balanceRefs = deltas.netDeltas.map((delta) => ({
      delta,
      ref: db.collection("balances").doc(`${groupId}_${currency}_${delta.personId}`),
    }));
    const pairRefs = deltas.pairDeltas.map((pair) => ({
      pair,
      ref: db.collection("pairBalances").doc(`${groupId}_${currency}_${pair.pairKey}`),
    }));

    const refs = [...balanceRefs, ...pairRefs].map((item) => item.ref);
    const snapshots = refs.length ? await tx.getAll(...refs) : [];
    const balanceSnaps = snapshots.slice(0, balanceRefs.length);
    const pairSnaps = snapshots.slice(balanceRefs.length);

    const updatedBalances: BalanceRecord[] = [];
    for (let i = 0; i < balanceRefs.length; i += 1) {
      const { delta, ref } = balanceRefs[i]!;
      const snap = balanceSnaps[i]!;
      const existing = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
      const person = target.peopleByPersonId.get(delta.personId);
      const personUid = person?.uid ?? (typeof existing?.uid === "string" ? existing.uid : null);
      const displayName =
        person?.displayName ??
        (typeof existing?.displayName === "string" ? existing.displayName : delta.personId);
      const previousNet = storedAmount(existing, "netMinor");

      const authorizedUids = Array.from(
        new Set([...target.activeMemberUids, ...(personUid ? [personUid] : [])]),
      );

      const nextBalance = balanceRecordSchema.parse({
        balanceId: ref.id,
        scopeId: groupId,
        scopeType: "group",
        groupId,
        currency,
        personId: delta.personId,
        uid: personUid,
        displayName,
        netMinor: previousNet + delta.deltaMinor,
        authorizedUids: authorizedUids.length > 0 ? authorizedUids : [delta.personId],
        updatedAt: nowIso,
      });
      updatedBalances.push(nextBalance);
      write(() => tx.set(ref, nextBalance));
    }

    for (let i = 0; i < pairRefs.length; i += 1) {
      const { pair, ref } = pairRefs[i]!;
      const snap = pairSnaps[i]!;
      const existing = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
      const lowPerson = target.peopleByPersonId.get(pair.personLow);
      const highPerson = target.peopleByPersonId.get(pair.personHigh);
      const previousAmount = storedAmount(existing, "amountMinor");

      const authorizedUids = Array.from(
        new Set([
          ...target.activeMemberUids,
          ...(lowPerson?.uid ? [lowPerson.uid] : []),
          ...(highPerson?.uid ? [highPerson.uid] : []),
        ]),
      );

      const nextPair: PairBalanceRecord = pairBalanceRecordSchema.parse({
        pairId: ref.id,
        scopeId: groupId,
        scopeType: "group",
        groupId,
        currency,
        personLow: pair.personLow,
        personHigh: pair.personHigh,
        personLowName:
          lowPerson?.displayName ??
          (typeof existing?.personLowName === "string" ? existing.personLowName : pair.personLow),
        personHighName:
          highPerson?.displayName ??
          (typeof existing?.personHighName === "string" ? existing.personHighName : pair.personHigh),
        amountMinor: previousAmount + pair.deltaMinor,
        authorizedUids: authorizedUids.length > 0 ? authorizedUids : [pair.personLow],
        updatedAt: nowIso,
      });
      write(() => tx.set(ref, nextPair));
    }

    return updatedBalances;
  }

  // Standalone scope: update bilateral pair balances and per-pair net balances so
  // unrelated counterparties never gain visibility into each other's balances.
  const pairEntries = deltas.pairDeltas.map((pair) => {
    const pairScopeId = `standalone_${pair.pairKey}`;
    return {
      pair,
      pairScopeId,
      pairRef: db.collection("pairBalances").doc(`standalone_${currency}_${pair.pairKey}`),
      lowBalanceRef: db.collection("balances").doc(`${pairScopeId}_${currency}_${pair.personLow}`),
      highBalanceRef: db.collection("balances").doc(`${pairScopeId}_${currency}_${pair.personHigh}`),
    };
  });

  const snaps = await Promise.all(
    pairEntries.flatMap((item) => [
      tx.get(item.pairRef),
      tx.get(item.lowBalanceRef),
      tx.get(item.highBalanceRef),
    ]),
  );

  const updatedBalances: BalanceRecord[] = [];
  for (let i = 0; i < pairEntries.length; i += 1) {
    const item = pairEntries[i]!;
    const pairSnap = snaps[i * 3]!;
    const lowSnap = snaps[i * 3 + 1]!;
    const highSnap = snaps[i * 3 + 2]!;

    const lowPerson = target.peopleByPersonId.get(item.pair.personLow);
    const highPerson = target.peopleByPersonId.get(item.pair.personHigh);
    const existingPair = pairSnap.exists ? (pairSnap.data() as Record<string, unknown>) : undefined;
    const lowExisting = lowSnap.exists ? (lowSnap.data() as Record<string, unknown>) : undefined;
    const highExisting = highSnap.exists ? (highSnap.data() as Record<string, unknown>) : undefined;

    const pairAuthorized = Array.from(
      new Set([...(lowPerson?.uid ? [lowPerson.uid] : []), ...(highPerson?.uid ? [highPerson.uid] : [])]),
    );
    const authorizedUids =
      pairAuthorized.length > 0 ? pairAuthorized : Array.from(new Set(target.activeMemberUids));

    const prevPairAmt = storedAmount(existingPair, "amountMinor");
    const prevLowNet = storedAmount(lowExisting, "netMinor");
    const prevHighNet = storedAmount(highExisting, "netMinor");
    if (prevLowNet !== prevPairAmt || prevHighNet !== -prevPairAmt)
      throw new RangeError("Standalone balances disagree");
    const nextPair = pairBalanceRecordSchema.parse({
      pairId: item.pairRef.id,
      scopeId: item.pairScopeId,
      scopeType: "standalone",
      groupId: null,
      currency,
      personLow: item.pair.personLow,
      personHigh: item.pair.personHigh,
      personLowName:
        lowPerson?.displayName ??
        (typeof existingPair?.personLowName === "string" ? existingPair.personLowName : item.pair.personLow),
      personHighName:
        highPerson?.displayName ??
        (typeof existingPair?.personHighName === "string"
          ? existingPair.personHighName
          : item.pair.personHigh),
      amountMinor: prevPairAmt + item.pair.deltaMinor,
      authorizedUids,
      updatedAt: nowIso,
    });
    write(() => tx.set(item.pairRef, nextPair));

    const nextLow = balanceRecordSchema.parse({
      balanceId: item.lowBalanceRef.id,
      scopeId: item.pairScopeId,
      scopeType: "standalone",
      groupId: null,
      currency,
      personId: item.pair.personLow,
      uid: lowPerson?.uid ?? null,
      displayName:
        lowPerson?.displayName ??
        (typeof lowExisting?.displayName === "string" ? lowExisting.displayName : item.pair.personLow),
      netMinor: prevLowNet + item.pair.deltaMinor,
      authorizedUids,
      updatedAt: nowIso,
    });
    write(() => tx.set(item.lowBalanceRef, nextLow));
    updatedBalances.push(nextLow);

    const nextHigh = balanceRecordSchema.parse({
      balanceId: item.highBalanceRef.id,
      scopeId: item.pairScopeId,
      scopeType: "standalone",
      groupId: null,
      currency,
      personId: item.pair.personHigh,
      uid: highPerson?.uid ?? null,
      displayName:
        highPerson?.displayName ??
        (typeof highExisting?.displayName === "string" ? highExisting.displayName : item.pair.personHigh),
      netMinor: prevHighNet - item.pair.deltaMinor,
      authorizedUids,
      updatedAt: nowIso,
    });
    write(() => tx.set(item.highBalanceRef, nextHigh));
    updatedBalances.push(nextHigh);
  }

  return updatedBalances;
}
