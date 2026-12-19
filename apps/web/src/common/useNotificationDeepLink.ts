import {
  expenseSchema,
  settlementSchema,
  type ExpenseRecord,
  type SettlementRecord,
} from "@billmates/schemas";
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router";
import { getServices } from "../firebase";

export function useNotificationDeepLink({
  expenses,
  settlements,
  onOpenExpense,
  onOpenSettlement,
}: {
  expenses: readonly ExpenseRecord[];
  settlements: readonly SettlementRecord[];
  onOpenExpense: (expense: ExpenseRecord) => void;
  onOpenSettlement?: (settlement: SettlementRecord) => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const expenseId = searchParams.get("expense");
  const settlementId = searchParams.get("settlement");
  const handledRef = useRef<string | null>(null);

  const clearDeepLinkParams = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("expense");
        next.delete("settlement");
        return next;
      },
      { replace: true },
    );
  };

  useEffect(() => {
    if (!expenseId && !settlementId) {
      handledRef.current = null;
      return;
    }

    const key = expenseId ? `expense:${expenseId}` : `settlement:${settlementId}`;
    if (handledRef.current === key) return;

    if (expenseId) {
      const local = expenses.find((item) => item.expenseId === expenseId);
      if (local) {
        handledRef.current = key;
        onOpenExpense(local);
        clearDeepLinkParams();
        return;
      }

      let cancelled = false;
      handledRef.current = key;
      void getDoc(doc(getServices().db, "expenses", expenseId))
        .then((snap) => {
          if (cancelled) return;
          if (snap.exists()) {
            const parsed = expenseSchema.safeParse(snap.data());
            if (parsed.success) onOpenExpense(parsed.data);
          }
          clearDeepLinkParams();
        })
        .catch(() => {
          if (!cancelled) clearDeepLinkParams();
        });
      return () => {
        cancelled = true;
      };
    }

    if (settlementId && onOpenSettlement) {
      const local = settlements.find((item) => item.settlementId === settlementId);
      if (local) {
        handledRef.current = key;
        onOpenSettlement(local);
        clearDeepLinkParams();
        return;
      }

      let cancelled = false;
      handledRef.current = key;
      void getDoc(doc(getServices().db, "settlements", settlementId))
        .then((snap) => {
          if (cancelled) return;
          if (snap.exists()) {
            const parsed = settlementSchema.safeParse(snap.data());
            if (parsed.success) onOpenSettlement(parsed.data);
          }
          clearDeepLinkParams();
        })
        .catch(() => {
          if (!cancelled) clearDeepLinkParams();
        });
      return () => {
        cancelled = true;
      };
    }
  }, [expenseId, settlementId, expenses, settlements]);
}
