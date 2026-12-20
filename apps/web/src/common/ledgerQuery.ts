import { addDays, startOfDay, subMonths } from "date-fns";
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

export function ledgerWindow(now: Date, period = 0) {
  // Anchor every boundary to the opening day to avoid drift after a short month.
  const today = startOfDay(now);
  return {
    since: subMonths(today, (period + 1) * 2).toISOString(),
    until: (period === 0
      ? addDays(today, 1)
      : subMonths(today, period * 2)
    ).toISOString(),
  };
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
    streams.push({ name: "expenses", authorized: true, scopeIds });
    streams.push({ name: "settlements", authorized: true, scopeIds });
  }
  return streams;
}

export const LEDGER_PAGE_SIZE = 25;

// Hold back sparse rows until every unfinished stream has reached their date.
export function ledgerBoundary(dates: (string | undefined)[]) {
  return dates.reduce<string>(
    (latest, date) => (date && date > latest ? date : latest),
    "",
  );
}

export function ledgerQuery(
  source: CollectionReference,
  uid: string,
  stream: LedgerStream,
  window: ReturnType<typeof ledgerWindow>,
  cursor?: QueryDocumentSnapshot | null,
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
    limit(LEDGER_PAGE_SIZE),
  );
}
