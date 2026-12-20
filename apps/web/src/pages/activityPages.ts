import type {
  ExpenseRecord,
  ImportJobSummary,
  SettlementRecord,
} from "@billmates/schemas";

export type ActivityRecord =
  | ExpenseRecord
  | SettlementRecord
  | ImportJobSummary;
export type ActivityFilter = "all" | "expenses" | "settlements" | "personal";
export type ActivityKey = { createdAt: string; id: string };

export function activityKey(row: ActivityRecord): ActivityKey {
  const id =
    "expenseId" in row
      ? row.expenseId
      : "settlementId" in row
        ? row.settlementId
        : row.importId;
  return { id, createdAt: row.createdAt };
}

// Match Firestore's descending createdAt and document ID order, including ties.
export function compareActivity(a: ActivityKey, b: ActivityKey) {
  if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt ? -1 : 1;
  return a.id === b.id ? 0 : a.id > b.id ? -1 : 1;
}
