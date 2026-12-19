import { formatMinorUnits, type CurrencyCode } from "@billmates/core";
import type { CreateExpenseInput, ExpenseRecord, GroupSummary } from "@billmates/schemas";
import { type NotificationRecord } from "@billmates/schemas";
import { writeNotificationInTx } from "../triggers/notifications";
import type { CreateExpenseTxOptions } from "./expenseCreate";

export function notifyExpenseParticipants({
  input,
  group,
  options,
  expense,
  currency,
  recipientUids,
  recipientUserSnaps,
  tx,
  actorName,
  scopeId,
  nowIso,
}: {
  input: CreateExpenseInput;
  group: GroupSummary | null;
  options: CreateExpenseTxOptions;
  expense: ExpenseRecord;
  currency: CurrencyCode;
  recipientUids: string[];
  recipientUserSnaps: FirebaseFirestore.DocumentSnapshot[];
  tx: FirebaseFirestore.Transaction;
  actorName: string;
  scopeId: string;
  nowIso: string;
}) {
  const scopeLabel =
    input.scopeType === "group"
      ? group!.name
      : input.scopeType === "personal"
        ? "Personal"
        : "Outside groups";

  const createdNotifications: NotificationRecord[] = [];
  const notifKind = options.notificationKind ?? "expense";
  const formattedTotal = formatMinorUnits(expense.totalMinor, currency);
  for (let i = 0; i < recipientUids.length; i += 1) {
    const rUid = recipientUids[i]!;
    const rSnap = recipientUserSnaps[i]!;
    const written = writeNotificationInTx({
      tx,
      recipientUserData: rSnap.data() as Record<string, unknown> | undefined,
      payload: {
        recipientUid: rUid,
        kind: notifKind,
        title: notifKind === "recurring_posted" ? "Recurring expense posted" : "New expense added",
        body:
          notifKind === "recurring_posted"
            ? `Posted "${expense.description}" (${formattedTotal}) in ${scopeLabel}.`
            : `${actorName} added "${expense.description}" (${formattedTotal}) in ${scopeLabel}.`,
        scopeId,
        relatedId: expense.expenseId,
        eventOccurredAt: options.extraEventAt ?? nowIso,
      },
      nowIso,
    });
    if (written) createdNotifications.push(written);
  }

  return { createdNotifications, scopeLabel };
}
