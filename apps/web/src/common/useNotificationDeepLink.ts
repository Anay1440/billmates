import {
  expenseSchema,
  settlementSchema,
  type ExpenseRecord,
  type SettlementRecord,
} from "@billmates/schemas";
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useRef } from "react";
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
  const pending = useRef<ExpenseRecord | SettlementRecord | null>(null);
  const handlesLink = hasLink && (kind === "expense" || kind === "settlement");
  // Only the matching record can supersede an in-flight lookup. Unrelated
  // ledger snapshots and freshly assembled lists must leave it running.
  const local = !id || !handlesLink
    ? null
    : kind === "expense"
      ? expenses.find((item) => item.expenseId === id)
      : settlements.find((item) => item.settlementId === id);

  useEffect(() => {
    if (!handlesLink) {
      // Wait for the router to commit the clean URL before the dialog pushes
      // its Back entry. Another snapshot must never replace that entry.
      const record = pending.current;
      pending.current = null;
      if (!record || (groupId && record.groupId !== groupId)) return;
      if ("expenseId" in record) onOpenExpense(record);
      else onOpenSettlement(record);
      return;
    }
    if (pending.current) return;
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
        pending.current = record ?? null;
        void navigate(view, { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [
    handlesLink,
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
