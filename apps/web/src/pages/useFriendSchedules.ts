import { recurringExpenseSchema, type RecurringExpenseRecord } from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { getServices } from "../firebase";

export function useFriendSchedules({
  accountUid,
  myPersonIds,
  otherIds,
  enabled,
}: {
  accountUid: string;
  myPersonIds: ReadonlySet<string>;
  otherIds: ReadonlySet<string>;
  enabled: boolean;
}) {
  const [schedules, setSchedules] = useState<RecurringExpenseRecord[]>([]);
  const [loading, setLoading] = useState(enabled);

  const myKey = Array.from(myPersonIds).sort().join(",");
  const otherKey = Array.from(otherIds).sort().join(",");

  useEffect(() => {
    if (!enabled) {
      setSchedules([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { db } = getServices();
    const q = query(
      collection(db, "recurringExpenses"),
      where("authorizedUids", "array-contains", accountUid),
      orderBy("createdAt", "desc"),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.metadata.fromCache && snap.empty) return;
        const list: RecurringExpenseRecord[] = [];
        for (const docSnap of snap.docs) {
          const parsed = recurringExpenseSchema.safeParse(docSnap.data());
          if (!parsed.success) continue;
          const sched = parsed.data;
          if (sched.scopeType !== "standalone" || sched.status === "ended") continue;
          const involvesMe = sched.participantIds.some((id) => myPersonIds.has(id));
          const involvesOther = sched.participantIds.some((id) => otherIds.has(id));
          if (involvesMe && involvesOther) list.push(sched);
        }
        setSchedules(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );
    return () => unsub();
  }, [accountUid, myKey, otherKey, enabled]);

  return { schedules, loading };
}
