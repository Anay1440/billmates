import {
  recurringExpenseSchema,
  type RecurringExpenseRecord,
} from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { getServices } from "../firebase";
import type { useGroupState } from "../pages/useGroupState";

export function subscribePersonalGroup(
  state: ReturnType<typeof useGroupState>,
): (() => void) | undefined {
  const {
    account,
    setMembers,
    setMembersLoading,
    setGroupBalances,
    setPairBalances,
    setGroupSchedules,
    setResumableImportJob,
  } = state;

  setMembers([
    {
      personId: account.uid,
      kind: "user",
      uid: account.uid,
      displayName: account.displayName,
      username: account.username,
      status: "active",
      joinedAt: account.createdAt,
      leftAt: null,
      addedBy: account.uid,
    },
  ]);
  setMembersLoading(false);
  setGroupBalances([]);
  setPairBalances([]);
  setResumableImportJob(null);

  const { db } = getServices();
  const personalSchedulesQuery = query(
    collection(db, "recurringExpenses"),
    where("authorizedUids", "array-contains", account.uid),
    orderBy("createdAt", "desc"),
    limit(25),
  );
  const unsubSchedules = onSnapshot(personalSchedulesQuery, (snapshot) => {
    if (snapshot.metadata.fromCache && snapshot.empty) return;
    const list: RecurringExpenseRecord[] = [];
    for (const docSnap of snapshot.docs) {
      const parsed = recurringExpenseSchema.safeParse(docSnap.data());
      if (parsed.success && parsed.data.scopeType === "personal" && parsed.data.status !== "ended") {
        list.push(parsed.data);
      }
    }
    setGroupSchedules(list);
  });

  return unsubSchedules;
}
