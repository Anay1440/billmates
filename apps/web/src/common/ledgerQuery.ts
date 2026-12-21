import {
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type CollectionReference,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { friendPairScopeIds } from "../utils/friendFilter";
import { twoWeekWindow, type DateWindow } from "./dateWindow";

export type LedgerTarget =
  | { kind: "group"; gid: string; active: boolean }
  | { kind: "personal"; gid: string }
  | { kind: "friend"; mine: string[]; theirs: string[] };

export type LedgerStream = {
  name: "expenses" | "settlements";
  groupId?: string;
  authorized: boolean;
  scopeIds?: string[];
  scopeType?: "personal" | "standalone";
};

export function ledgerWindow(now: Date, period = 0): DateWindow {
  return twoWeekWindow(now, period);
}

export function ledgerStreams(target: LedgerTarget): LedgerStream[] {
  if (target.kind === "personal") {
    return [{ name: "expenses", authorized: true, scopeType: "personal" }];
  }
  if (target.kind === "group") {
    const access = { groupId: target.gid, authorized: !target.active };
    return [
      { name: "expenses", ...access },
      { name: "settlements", ...access },
    ];
  }
  // Multi-person standalone expenses have a different scope ID from the pair.
  const streams: LedgerStream[] = [
    { name: "expenses", authorized: true, scopeType: "standalone" },
  ];
  const ids = friendPairScopeIds(target.mine, target.theirs);
  for (let i = 0; i < ids.length; i += 30) {
    const scopeIds = ids.slice(i, i + 30);
    // The standalone stream above already includes two-person expenses.
    streams.push({ name: "settlements", authorized: true, scopeIds });
  }
  return streams;
}

export const LEDGER_PAGE_SIZE = 25;

export function ledgerQuery(
  source: CollectionReference,
  uid: string,
  stream: LedgerStream,
  window: DateWindow,
  cursor?: QueryDocumentSnapshot | null,
  pageSize = LEDGER_PAGE_SIZE,
) {
  const date = stream.name === "expenses" ? "expenseDate" : "settlementDate";
  return query(
    source,
    ...(stream.authorized
      ? [where("authorizedUids", "array-contains", uid)]
      : []),
    ...(stream.groupId ? [where("groupId", "==", stream.groupId)] : []),
    ...(stream.scopeType ? [where("scopeType", "==", stream.scopeType)] : []),
    ...(stream.scopeIds ? [where("scopeId", "in", stream.scopeIds)] : []),
    orderBy(date, "desc"),
    where(date, ">=", window.since),
    where(date, "<", window.until),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(pageSize),
  );
}
