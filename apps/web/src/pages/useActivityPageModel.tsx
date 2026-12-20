import {
  expenseSchema,
  importJobSummarySchema,
  settlementSchema,
  type ExpenseRecord,
  type ImportJobSummary,
  type SettlementRecord,
} from "@billmates/schemas";
import { activityBoundary, compareActivity, type ActivityFilter } from "./activityPages";
import { useActivitySource } from "./useActivitySource";
import { useEffect, useRef, useState } from "react";
import { useAppShell } from "../components/AppShell";
import { callBackend, formatFirebaseError, useAuth } from "../context/AuthContext";
import { useOffline } from "../offline/OfflineContext";
import { settlementNames } from "../common/ledgerNames";
import { useNotificationDeepLink } from "../common/useNotificationDeepLink";

export function useActivityPageModel() {
  const { account, groups, openAddExpense } = useAppShell();
  const { isOnline, pendingDrafts, syncing, syncNow, retryNeedsReviewDraft, discardDraft } =
    useOffline();
  const { undoImportJob } = useAuth();
  const [legacy, setLegacy] = useState<ImportJobSummary[]>([]);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const expenseSource = useActivitySource(account.uid, "expenses", expenseSchema);
  const settlementSource = useActivitySource(account.uid, "settlements", settlementSchema);
  const importSource = useActivitySource(account.uid, "importActivity", importJobSummarySchema);
  const expenses = expenseSource.rows;
  const settlements = settlementSource.rows;
  const imports = importSource.rows;
  const sources = [expenseSource, settlementSource, importSource];
  const active = sources.filter(source => filter === "all" ||
    source.name === (filter === "personal" ? "expenses" : filter));
  const loading = active.some(source => source.loading);
  const next = activityBoundary(sources, filter);
  const failed = active.find(source => source.error && !source.ready);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [undoError, setUndoError] = useState("");
  const [pendingUndo, setPendingUndo] = useState<{
    job: ImportJobSummary;
    groupName: string;
  } | null>(null);
  async function undo(job: ImportJobSummary) {
    setUndoing(job.importId);
    setUndoError("");
    try {
      for (;;) {
        const result = await undoImportJob({
          importId: job.importId,
          maxRows: 25,
        });
        if (result.done) {
          importSource.replace(result.job);
          setLegacy(rows => rows.map(row => row.importId === result.job.importId ? result.job : row));
          break;
        }
      }
      setPendingUndo(null);
    } catch (error) {
      setUndoError(formatFirebaseError(error));
    } finally {
      setUndoing(null);
    }
  }
  const [inspectedExpense, setInspectedExpense] = useState<ExpenseRecord | null>(null);
  const [inspectedSettlement, setInspectedSettlement] = useState<SettlementRecord | null>(null);

  useNotificationDeepLink({
    expenses,
    settlements,
    onOpenExpense: setInspectedExpense,
    onOpenSettlement: setInspectedSettlement,
  });

  const legacyIds = JSON.stringify(
    [
      ...new Set(
        [...expenses, ...settlements].flatMap((item) =>
          item.sourceChannel === "web" && item.importSource ? [item.importSource.importId] : [],
        ),
      ),
    ].sort(),
  );
  const requested = useRef(new Set<string>());
  useEffect(() => {
    if (!isOnline) return;
    const ids: string[] = JSON.parse(legacyIds);
    const missing = ids.filter(id => !requested.current.has(id));
    for (let i = 0; i < missing.length; i += 60) {
      const batch = missing.slice(i, i + 60);
      batch.forEach(id => requested.current.add(id));
      void callBackend<string[], unknown>("getLegacyImportActivity", batch)
        .then(data => {
          const jobs = importJobSummarySchema.array().parse(data);
          setLegacy(previous => previous.concat(jobs));
        })
        .catch(() => {
          batch.forEach(id => requested.current.delete(id));
          setUndoError("Could not load earlier imports.");
        });
    }
  }, [legacyIds, isOnline]);
  const visibleLegacy = new Set<string>(JSON.parse(legacyIds));
  const jobs = [...imports, ...legacy.filter(j => visibleLegacy.has(j.importId) &&
    !imports.some(i => i.importId === j.importId))];
  const shortName = settlementNames(settlements);
  const filteredExpenses = expenses.filter((e) => {
    if (e.importSource) return false;
    if (filter === "settlements") return false;
    if (filter === "personal") return e.scopeType === "personal";
    return true;
  });
  const filteredSettlements =
    filter === "all" || filter === "settlements" ? settlements.filter((s) => !s.importSource) : [];

  const timeline = [
    ...jobs
      .filter((j) => filter === "all" && j.importedCount + j.replayedCount > 0)
      .map((item) => ({
        kind: "import" as const,
        id: item.importId,
        createdAt: item.createdAt,
        item,
      })),
    ...filteredExpenses.map((e) => ({
      kind: "expense" as const,
      id: e.expenseId,
      createdAt: e.createdAt,
      item: e,
    })),
    ...filteredSettlements.map((s) => ({
      kind: "settlement" as const,
      id: s.settlementId,
      createdAt: s.createdAt,
      item: s,
    })),
  ].filter(row => !next?.cursor || compareActivity(row, next.cursor) <= 0).sort(compareActivity);

  const inspectedGroup = inspectedExpense?.groupId
    ? groups.find((g) => g.groupId === inspectedExpense.groupId)
    : null;

  return {
    account,
    groups,
    openAddExpense,
    isOnline,
    pendingDrafts,
    syncing,
    syncNow,
    retryNeedsReviewDraft,
    discardDraft,
    undoing,
    undoError,
    setUndoError,
    pendingUndo,
    setPendingUndo,
    undo,
    expenses,
    settlements,
    filter,
    setFilter,
    loading,
    hasOlder: Boolean(next),
    loadOlder: next?.load,
    loadingOlder: sources.some(source => source.busy),
    canLoad: isOnline && active.every(source => source.ready),
    pageError: failed?.error || next?.error,
    retry: failed?.retry,
    replaceExpense: expenseSource.replace,
    replaceSettlement: settlementSource.replace,
    inspectedExpense,
    setInspectedExpense,
    inspectedSettlement,
    setInspectedSettlement,
    shortName,
    timeline,
    inspectedGroup,
  };
}
export type ActivityPageModel = NonNullable<ReturnType<typeof useActivityPageModel>>;
