import { formatMinorUnits } from "@billmates/core";
import type { ExpenseRecord, SettlementRecord } from "@billmates/schemas";
import type { LedgerPerson } from "./helpers";
import type { Notify } from "./notify";

const expenseActions = {
  edit: ["expense_edited", "Expense edited", "edited"],
  delete: ["expense_deleted", "Expense deleted", "deleted"],
  undoCreate: ["expense_deleted", "Expense creation undone", "undid the creation of"],
  undoEdit: ["expense_restored", "Expense edit undone", "undid an edit to"],
  undoDelete: ["expense_restored", "Expense restored", "undid the deletion of"],
} as const;

export async function notifyExpenseChange(args: {
  notify: Notify;
  action: keyof typeof expenseActions;
  expense: ExpenseRecord;
  activeMemberUids: string[];
  actorUid: string;
  actorName: string;
  nowIso: string;
}) {
  const { expense, actorUid, actorName, nowIso } = args;
  if (expense.scopeType === "personal") return;
  const [kind, title, verb] = expenseActions[args.action];
  const amount = formatMinorUnits(expense.totalMinor, expense.currency);
  const group = expense.groupName ? ` in ${expense.groupName}` : "";
  await args.notify({
    actorUid,
    recipientUids: expense.scopeType === "group" ? args.activeMemberUids : expense.authorizedUids,
    kind,
    title,
    body: `${actorName} ${verb} "${expense.description}" (${amount})${group}.`,
    scopeId: expense.scopeId,
    relatedId: expense.expenseId,
    nowIso,
  });
}

export async function notifyRepaymentChange(args: {
  notify: Notify;
  action: "edit" | "delete" | "undo";
  settlement: SettlementRecord;
  peopleByPersonId: ReadonlyMap<string, LedgerPerson>;
  actorUid: string;
  nowIso: string;
}) {
  const { settlement, action, actorUid, peopleByPersonId, nowIso } = args;
  const parties = [settlement.fromPersonId, settlement.toPersonId].map((id) => peopleByPersonId.get(id));
  const actor = parties.find((person) => person?.uid === actorUid);
  const recipientUids = parties.flatMap((person) => person?.uid ?? []);
  const amount = formatMinorUnits(settlement.amountMinor, settlement.currency);
  const group = settlement.groupName ? ` in ${settlement.groupName}` : "";
  const verb = action === "edit" ? "edited" : action === "delete" ? "deleted" : "undid";
  await args.notify({
    actorUid,
    recipientUids,
    kind: action === "edit" ? "repayment_edited" : "repayment_deleted",
    title: action === "undo" ? "Repayment undone" : `Repayment ${verb}`,
    body: `${actor?.displayName ?? "A member"} ${verb} the ${amount} repayment${group}.`,
    scopeId: settlement.scopeId,
    relatedId: settlement.settlementId,
    nowIso,
  });
}
