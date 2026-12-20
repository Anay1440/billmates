import {
  expenseSchema,
  settlementSchema,
  type ExpenseRecord,
  type SettlementRecord,
} from "@billmates/schemas";
import { doc, getDoc } from "firebase/firestore";
import { useEffect } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { getServices } from "../firebase";
import { notificationDestination } from "./notificationDestination";

export function useNotificationDeepLink({
  expenses,
  settlements,
  onOpenExpense,
  onOpenSettlement,
}: {
  expenses: readonly ExpenseRecord[];
  settlements: readonly SettlementRecord[];
  onOpenExpense: (expense: ExpenseRecord) => void;
  onOpenSettlement: (settlement: SettlementRecord) => void;
}) {
  const { pathname, search } = useLocation();
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { view, kind, id, hasLink } = notificationDestination(pathname, search);
  // Only the matching record can supersede an in-flight lookup. Unrelated
  // ledger snapshots and freshly assembled lists must leave it running.
  const local = !id
    ? null
    : kind === "expense"
      ? expenses.find((item) => item.expenseId === id)
      : settlements.find((item) => item.settlementId === id);

  useEffect(() => {
    if (!hasLink) return;
    let cancelled = false;
    async function resolve() {
      if (!id || local) return local;
      const collection = kind === "expense" ? "expenses" : "settlements";
      const snapshot = await getDoc(doc(getServices().db, collection, id));
      const schema = kind === "expense" ? expenseSchema : settlementSchema;
      return schema.safeParse(snapshot.data()).data;
    }
    void resolve()
      .catch(() => null)
      .then((record) => {
        if (cancelled) return;
        // Replace before the dialog pushes its Back-dismiss history entry.
        void navigate(view, { replace: true });
        if (!record || (groupId && record.groupId !== groupId)) return;
        if ("expenseId" in record) onOpenExpense(record);
        else onOpenSettlement(record);
      });
    return () => {
      cancelled = true;
    };
  }, [
    hasLink,
    view,
    kind,
    id,
    local,
    groupId,
    navigate,
    onOpenExpense,
    onOpenSettlement,
  ]);
}
