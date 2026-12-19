import { formatMinorUnits, type ComputedLedgerDeltas, type CurrencyCode } from "@billmates/core";
import type { ExpenseParticipantShare, ExpenseRecord, GroupMember, SourceChannel } from "@billmates/schemas";
import { randomUUID } from "node:crypto";
import { db } from "../admin";
import type { LedgerPerson } from "./helpers";

export const EXPENSE_RATE_LIMIT_MAX = 19;
export const EXPENSE_RATE_LIMIT_WINDOW_MS = 60_000;

export class RateLimitError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, message?: string) {
    super(message ?? `Too many expenses created recently. Retry after ${retryAfterSeconds}s.`);
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface ExpenseSource {
  readonly channel: SourceChannel;
  readonly clientName: string;
  readonly grantId: string | null;
}

export function filterActiveTimestamps(raw: unknown, nowMs: number): number[] {
  if (!Array.isArray(raw)) return [];
  const cutoff = nowMs - EXPENSE_RATE_LIMIT_WINDOW_MS;
  return raw
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > cutoff)
    .sort((a, b) => a - b);
}

export function computeRetryAfterSeconds(timestamps: readonly number[], nowMs: number): number {
  const oldest = timestamps[0] ?? nowMs;
  const waitMs = Math.max(1000, oldest + EXPENSE_RATE_LIMIT_WINDOW_MS - nowMs);
  return Math.ceil(waitMs / 1000);
}

export function deltasFromExpenseRecord(expense: ExpenseRecord): ComputedLedgerDeltas {
  if (expense.splitMethod === "imported_net" && expense.importedNet) {
    return {
      netDeltas: expense.importedNet.netAllocations
        .map((allocation) => ({
          personId: allocation.personId,
          deltaMinor: allocation.netMinor,
        }))
        .filter((delta) => delta.deltaMinor !== 0),
      pairDeltas: expense.pairAllocations,
    };
  }
  return {
    netDeltas: expense.participants
      .map((p) => ({
        personId: p.personId,
        deltaMinor: p.paidMinor - p.shareMinor,
      }))
      .filter((d) => d.deltaMinor !== 0),
    pairDeltas: expense.pairAllocations,
  };
}

export function buildExpenseReceiptText(args: {
  actionLabel: string;
  description: string;
  scopeLabel: string;
  currency: CurrencyCode;
  totalMinor: number;
  actorUid: string;
  actorPersonId: string;
  participants: readonly ExpenseParticipantShare[];
}): string {
  const totalFormatted = formatMinorUnits(args.totalMinor, args.currency);
  const payers = args.participants.filter((p) => p.paidMinor > 0);
  const payerText =
    payers.length === 1
      ? payers[0]!.personId === args.actorUid || payers[0]!.personId === args.actorPersonId
        ? "you"
        : payers[0]!.displayName
      : payers
          .map(
            (p) =>
              `${p.personId === args.actorUid || p.personId === args.actorPersonId ? "you" : p.displayName} (${formatMinorUnits(p.paidMinor, args.currency)})`,
          )
          .join(" & ");

  const shareValues = Array.from(new Set(args.participants.map((p) => p.shareMinor)));
  const shareSummary =
    shareValues.length === 1
      ? `${formatMinorUnits(shareValues[0]!, args.currency)} each`
      : `${formatMinorUnits(Math.min(...shareValues), args.currency)}–${formatMinorUnits(Math.max(...shareValues), args.currency)}`;

  const obligations: string[] = [];
  if (payers.length === 1) {
    const singlePayer = payers[0]!;
    const singlePayerLabel =
      singlePayer.personId === args.actorUid || singlePayer.personId === args.actorPersonId
        ? "you"
        : singlePayer.displayName;
    for (const p of args.participants) {
      if (p.personId !== singlePayer.personId && p.shareMinor > 0) {
        const debtorLabel =
          p.personId === args.actorUid || p.personId === args.actorPersonId
            ? "You owe"
            : `${p.displayName} owes`;
        obligations.push(
          `${debtorLabel} ${singlePayerLabel} ${formatMinorUnits(p.shareMinor, args.currency)}`,
        );
      }
    }
  }
  const obligationSuffix = obligations.length > 0 ? ` ${obligations.join(". ")}.` : "";
  return `${args.actionLabel} ${args.description} · ${args.scopeLabel} · ${totalFormatted} paid by ${payerText} · ${shareSummary}.${obligationSuffix}`;
}

export function collectRawParticipantIds(input: {
  payerId?: string;
  contributions?: ReadonlyArray<{ personId: string }>;
  participantIds?: readonly string[];
  exactShares?: ReadonlyArray<{ personId: string }>;
  percentageShares?: ReadonlyArray<{ personId: string }>;
  weightedShares?: ReadonlyArray<{ personId: string }>;
  itemized?: {
    items: ReadonlyArray<{ participantIds: readonly string[] }>;
    adjustmentAllocations?: {
      discount?: ReadonlyArray<{ personId: string }>;
      tax?: ReadonlyArray<{ personId: string }>;
      tip?: ReadonlyArray<{ personId: string }>;
    };
  };
}): string[] {
  const ids = new Set<string>();
  if (input.payerId) ids.add(input.payerId);
  for (const c of input.contributions ?? []) ids.add(c.personId);
  for (const id of input.participantIds ?? []) ids.add(id);
  for (const e of input.exactShares ?? []) ids.add(e.personId);
  for (const e of input.percentageShares ?? []) ids.add(e.personId);
  for (const e of input.weightedShares ?? []) ids.add(e.personId);
  if (input.itemized) {
    for (const item of input.itemized.items) {
      for (const id of item.participantIds) ids.add(id);
    }
    for (const e of input.itemized.adjustmentAllocations?.discount ?? []) {
      ids.add(e.personId);
    }
    for (const e of input.itemized.adjustmentAllocations?.tax ?? []) {
      ids.add(e.personId);
    }
    for (const e of input.itemized.adjustmentAllocations?.tip ?? []) {
      ids.add(e.personId);
    }
  }
  return Array.from(ids);
}

export function buildPeopleMapsFromMembers(members: readonly GroupMember[]): {
  peopleByPersonId: Map<string, LedgerPerson>;
  peopleByUid: Map<string, LedgerPerson>;
} {
  const peopleByPersonId = new Map<string, LedgerPerson>();
  const peopleByUid = new Map<string, LedgerPerson>();
  for (const m of members) {
    const person: LedgerPerson = {
      personId: m.personId,
      uid: m.uid,
      displayName: m.displayName,
      status: m.status,
    };
    peopleByPersonId.set(m.personId, person);
    if (m.uid) {
      peopleByUid.set(m.uid, person);
    }
  }
  return { peopleByPersonId, peopleByUid };
}

function isTransactionClosedError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = "code" in err ? (err as { code?: unknown }).code : undefined;
  const msg =
    "message" in err && typeof (err as { message?: unknown }).message === "string"
      ? (err as { message: string }).message
      : "";
  return code === 3 && msg.toLowerCase().includes("transaction is invalid or closed");
}

export async function runLedgerTransaction<T>(
  fn: (tx: FirebaseFirestore.Transaction) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await db.runTransaction(fn, { maxAttempts: 25 });
    } catch (err) {
      if (attempt === 0 && isTransactionClosedError(err)) {
        continue;
      }
      throw err;
    }
  }
  throw new Error("Transaction retry exhausted.");
}

export function newServerRetryKey(): string {
  return randomUUID();
}

export function checkExpenseLimit(snapshot: FirebaseFirestore.DocumentSnapshot | null, nowMs: number) {
  if (!snapshot) return null;
  const timestamps = filterActiveTimestamps(snapshot.data()?.timestampsMs, nowMs);
  if (timestamps.length >= EXPENSE_RATE_LIMIT_MAX)
    throw new RateLimitError(computeRetryAfterSeconds(timestamps, nowMs));
  return timestamps;
}
