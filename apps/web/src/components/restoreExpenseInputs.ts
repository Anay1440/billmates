import { itemizedConfigInputSchema } from "@billmates/schemas";
import { formatMinorInput } from "../common/AddExpenseSheetShared";
import type { useExpenseState } from "./useExpenseState";

export function savedValues(rows: unknown, key: "percent" | "weight") {
  const values: Record<string, string> = {};
  if (Array.isArray(rows))
    for (const row of rows) {
      if (typeof row?.personId === "string" && typeof row[key] === "number")
        values[row.personId] = String(row[key]);
    }
  return values;
}

export function restoreItems(state: ReturnType<typeof useExpenseState>, currency: string, raw: unknown) {
  const bill = itemizedConfigInputSchema.safeParse(raw).data;
  const format = (minor = 0) => formatMinorInput(minor, currency);
  state.setItems(
    (bill?.items ?? []).map((item, i) => ({
      key: "item_" + i,
      description: item.description ?? "",
      quantity: String(item.quantity ?? 1),
      amount: format(item.amountMinor / (item.quantity ?? 1)),
      participantIds: item.participantIds,
    })),
  );
  state.setDiscountInput(bill?.adjustmentRates?.discount ?? format(bill?.discountMinor));
  state.setTaxInput(bill?.adjustmentRates?.tax ?? format(bill?.taxMinor));
  state.setTipInput(bill?.adjustmentRates?.tip ?? format(bill?.tipMinor));
}
