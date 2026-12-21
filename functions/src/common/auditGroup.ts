import { canonicalPairKey, ledgerAudit } from "@billmates/core";
import {
  expenseSchema, settlementSchema, balanceRecordSchema, pairBalanceRecordSchema,
} from "@billmates/schemas";
import { FieldPath } from "firebase-admin/firestore";
import { db } from "../admin";

const PAGE = 100;

// All pages share one read-only Firestore snapshot. A timeout is an incomplete
// audit, never a successful verification or a reason to rewrite balances.
export function auditGroup(groupId: string, deep = true, currency?: string) {
  return auditScope(groupId, deep, currency);
}

export function auditStandalone(a: string, b: string, currency?: string) {
  const pair = canonicalPairKey(a, b);
  return auditScope("standalone_" + pair.pairKey, true, currency, pair);
}

function auditScope(scope: string, deep: boolean, currency?: string, pair?: ReturnType<typeof canonicalPairKey>) {
  return db.runTransaction(async tx => {
    const audit = ledgerAudit(deep, pair?.pairKey);
    let scanned = 0;
    let invalid = 0;
    let matched = 0;
    if (!pair && !(await tx.get(db.collection("groups").doc(scope))).exists)
      return { status: "missing", scanned } as const;
    const collections = deep ? ["expenses", "settlements", "balances", "pairBalances"]
      : ["balances", "pairBalances"];
    for (const name of collections) {
      const source = db.collection(name);
      const query = (pair && name === "expenses"
        ? source.where("participantIds", "array-contains", pair.personLow)
        : source.where(pair ? "scopeId" : "groupId", "==", scope)).orderBy(FieldPath.documentId());
      let after: string | undefined;
      while (true) {
        const page = await tx.get((after ? query.startAfter(after) : query).limit(PAGE));
        scanned += page.size;
        if (!deep && scanned > 300) return { status: "oversize", scanned } as const;
        for (const doc of page.docs) {
          const data = doc.data();
          if (currency && data.currency !== currency) continue;
          try {
            if (pair && name === "expenses") {
              if (data.scopeType !== "standalone" || !data.participantIds.includes(pair.personHigh)) continue;
            } else if (data.scopeType !== (pair ? "standalone" : "group") || data.scopeId !== scope) {
              throw new Error();
            }
            matched++;
            if (name === "expenses") {
              const row = expenseSchema.parse(data);
              if (row.expenseId !== doc.id) throw new Error();
              if (row.status === "active") audit.expense(row);
            } else if (name === "settlements") {
              const row = settlementSchema.parse(data);
              if (row.settlementId !== doc.id) throw new Error();
              if (row.status === "active") audit.settlement(row);
            } else if (name === "balances") {
              const row = balanceRecordSchema.parse(data);
              if (row.balanceId !== doc.id || doc.id !== [scope, row.currency, row.personId].join("_"))
                throw new Error();
              audit.net(row.currency, row.personId, row.netMinor);
            } else {
              const row = pairBalanceRecordSchema.parse(data);
              if (row.pairId !== doc.id ||
                doc.id !== [pair ? "standalone" : scope, row.currency, row.personLow + "__" + row.personHigh].join("_"))
                throw new Error();
              audit.pair(row.currency, row.personLow, row.personHigh, row.amountMinor);
            }
          } catch (error) {
            if (!(error instanceof Error)) throw error;
            invalid++;
          }
        }
        if (page.size < PAGE) break;
        after = page.docs.at(-1)!.id;
      }
    }
    if (pair && !matched && !invalid) return { status: "missing", scanned } as const;
    const result = audit.result();
    return {
      status: invalid || result.projection || result.nets || result.pairs ? "mismatch" : "ok",
      scanned, invalid, ...result,
    } as const;
  }, { readOnly: true });
}
