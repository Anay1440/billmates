import { CalendarDays, Paperclip, Users } from "lucide-react";
import { displayExpenseTime } from "../common/expenseTime";
import { buildExpensePreview } from "./buildExpensePreview";
import { buildExpenseSubmit } from "./buildExpenseSubmit";
import { useExpensePeople } from "./useExpensePeople";
import { useExpenseReset } from "./useExpenseReset";
import { useExpenseState } from "./useExpenseState";

export function useAddExpenseSheetModel(props: Parameters<typeof useExpenseState>[0]) {
  const draft = useExpenseState(props);
  const people = useExpensePeople(useExpenseReset(draft));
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
    participantIds,
    setItems,
    setDiscountInput,
    setTaxInput,
    setTipInput,
    repeatEnabled,
    peoplePool,
    descriptiveOnly,
    previewResult,
    isMe,
    detailNotes,
    extraNotes,
  } = state;
  function resetSplit() {
    setSplitMethod("equal");
    setMultiPayer(false);
    setPayerId(accountUid);
    setContributionsInput({});
    setItems([]);
    setDiscountInput("0");
    setTaxInput("0");
    setTipInput("0");
  }
  const shared = scopeType !== "personal" && !descriptiveOnly;
  const payerLabel = multiPayer
    ? "Multiple payers"
    : isMe(payerId)
      ? "You"
      : peoplePool.find((p) => p.personId === payerId)?.displayName;
  const sections = [
    ...(shared
      ? [
          {
            name: "Split" as const,
            icon: Users,
            label: "Payers & split",
            note: [
              payerLabel,
              splitMethod + " split",
              scopeType === "standalone"
                ? peoplePool
                    .filter((p) => participantIds.includes(p.personId) && !isMe(p.personId))
                    .map((p) => p.displayName)
                    .join(", ") || "Choose friends"
                : previewResult.ok
                  ? previewResult.shares.length + (previewResult.shares.length === 1 ? " person" : " people")
                  : null,
            ]
              .filter(Boolean)
              .join(" · "),
          },
        ]
      : []),
    {
      name: "Details" as const,
      icon: CalendarDays,
      label: "Metadata",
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
            note: extraNotes.join(" · ") || "Optional",
          },
        ]
      : []),
  ];
  return { ...state, resetSplit, sections };
}
export type AddExpenseSheetModel = NonNullable<ReturnType<typeof useAddExpenseSheetModel>>;
