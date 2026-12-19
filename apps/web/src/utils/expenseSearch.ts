import { localExpenseTime } from "../common/expenseTime";
import type { ExpenseRecord } from "@billmates/schemas";

type Searchable = Pick<
  ExpenseRecord,
  | "description"
  | "category"
  | "tags"
  | "createdByName"
  | "expenseDate"
  | "currency"
> & {
  participants: readonly Pick<
    ExpenseRecord["participants"][number],
    "paidMinor" | "displayName" | "personId"
  >[];
};

export function matchesExpense(
  expense: Searchable,
  search: string,
  category: string,
  isSelf: (id: string) => boolean,
) {
  if (category && expense.category !== category) return false;
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const fields = [
    expense.description,
    expense.category,
    localExpenseTime(expense.expenseDate),
    expense.currency,
    ...expense.tags,
    ...expense.participants
      .filter((p) => p.paidMinor > 0)
      .map((p) => p.displayName + (isSelf(p.personId) ? " you" : "")),
  ]
    .join(" ")
    .toLowerCase();
  return terms.every((term) => fields.includes(term));
}
