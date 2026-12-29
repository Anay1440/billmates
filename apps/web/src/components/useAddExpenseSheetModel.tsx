import { formatMinorUnits, calculateExpenseMinor } from "@billmates/core";
import { getSplitMethodLabel } from "../common/AddExpenseSheetShared";
import { CalendarDays, Paperclip, PieChart, Users, Wallet } from "lucide-react";
import { displayExpenseTime } from "../common/expenseTime";
import { buildExpensePreview } from "./buildExpensePreview";
import { buildExpenseSubmit } from "./buildExpenseSubmit";
import { formatSharedWithSummary } from "./ExpenseSharedWith";
import { useUnfinishedExpense } from "./useUnfinishedExpense";
import { useExpensePeople } from "./useExpensePeople";
import { useExpenseReset } from "./useExpenseReset";
import { useExpenseState } from "./useExpenseState";

export function useAddExpenseSheetModel(props: Parameters<typeof useExpenseState>[0]) {
  const draft = useExpenseState(props);
  const people = useExpensePeople(useUnfinishedExpense(useExpenseReset(draft)));
  if (!draft.open) return null;
  const state = buildExpenseSubmit(buildExpensePreview(people));
  const {
    accountUid,
    editingExpense,
    editingSchedule,
    scopeType,
    expenseDate,
    splitMethod,
    setSplitMethod,
    multiPayer,
    setMultiPayer,
    payerId,
    setPayerId,
    setContributionsInput,
    setItems,
    setDiscountInput,
    setTaxInput,
    setTipInput,
    repeatEnabled,
    peoplePool,
    descriptiveOnly,
    allocation,
    currency,
    payments,
    paymentTotal,
    panel,
    isMe,
    detailNotes,
    extraNotes,
  } = state;
  function resetSplit() {
    setSplitMethod("equal");
    setMultiPayer(false);
    setPayerId(accountUid);
    setContributionsInput({});
    state.setExactInput({});
    state.setPercentInput({});
    state.setWeightInput({});
    setItems([]);
    setDiscountInput("0");
    setTaxInput("0");
    setTipInput("0");
  }
  const shared = scopeType !== "personal" && !descriptiveOnly;
  const money = (value: number) => formatMinorUnits(value, currency);
  const contributors = (multiPayer ? peoplePool : []).flatMap((p) => {
    const paid = calculateExpenseMinor(state.contributionsInput[p.personId] ?? "", currency);
    return paid ? [{ ...p, paid }] : [];
  });
  const first = contributors.find((p) => isMe(p.personId)) ?? contributors[0];
  const others = contributors.length - 1;
  let payerLabel = isMe(payerId)
    ? "You"
    : (peoplePool.find((p) => p.personId === payerId)?.displayName ?? "Choose payer");
  if (multiPayer) {
    payerLabel = first
      ? state.personLabel(first.personId, first.displayName) + " " + money(first.paid)
      : "Enter payments";
    if (others > 0) payerLabel += " + " + others + (others === 1 ? " other" : " others");
  }
  const shares = allocation.ok ? allocation.shares : [];
  const count = shares.length;
  const perPerson = shares[0]?.shareMinor;
  const equal = splitMethod === "equal";
  const last = shares[count - 1]?.shareMinor;
  const each =
    equal && count > 1 && perPerson !== undefined && last !== undefined
      ? perPerson === last
        ? money(perPerson) + " each"
        : money(last) + "–" + money(perPerson) + " each"
      : null;
  const selection = state.orderedSelectedIds.length + " of " + peoplePool.length + " selected";
  const equalPanel = panel === "Split" && equal;
  const splitLabel = equalPanel
    ? [selection, each].filter(Boolean).join(" · ")
    : [
        equal ? "Equally" : getSplitMethodLabel(splitMethod) + " split",
        count ? count + (count === 1 ? " person" : " people") : null,
      ]
        .filter(Boolean)
        .join(" · ");
  let panelError: string | null = null;
  if (panel === "Split" && !allocation.ok) {
    panelError = equalPanel ? selection + " · " + allocation.message : allocation.message;
  }
  if (panel === "Payers") {
    if (payments && !payments.ok) panelError = payments.message;
    else if (multiPayer && !paymentTotal) panelError = "Set the expense total first.";
  }
  const sharedWithLabel = formatSharedWithSummary(state);
  const sections = [
    ...(!editingExpense && !editingSchedule
      ? [
          {
            name: "SharedWith" as const,
            icon: Users,
            label: "With",
            note: sharedWithLabel,
          },
        ]
      : []),
    ...(shared
      ? [
          { name: "Payers" as const, icon: Wallet, label: "Paid by", note: payerLabel },
          { name: "Split" as const, icon: PieChart, label: "Split", note: splitLabel },
        ]
      : []),
    {
      name: "Details" as const,
      icon: CalendarDays,
      label: "Date & category",
      note:
        [repeatEnabled ? null : displayExpenseTime(expenseDate, true), ...detailNotes]
          .filter(Boolean)
          .join(" · ") || "General",
    },
    ...(!descriptiveOnly
      ? [
          {
            name: "Extras" as const,
            icon: Paperclip,
            label: editingSchedule ? "Repeat" : editingExpense ? "Receipts" : "Receipts & repeat",
            note: extraNotes.join(" · "),
          },
        ]
      : []),
  ];
  return { ...state, resetSplit, sections, panelError, splitLabel };
}
export type AddExpenseSheetModel = NonNullable<ReturnType<typeof useAddExpenseSheetModel>>;
