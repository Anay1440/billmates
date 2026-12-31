import {
  importJobSummarySchema,
  type ExpenseRecord,
  type ImportJobSummary,
  type SettlementRecord,
} from "@billmates/schemas";
import { useEffect, useRef, useState } from "react";
import { settlementNames } from "../common/ledgerNames";
import { useNotificationDeepLink } from "../common/useNotificationDeepLink";
import { useAppShell } from "../components/AppShell";
import { callBackend, formatFirebaseError, useAuth } from "../context/AuthContext";
import { useOffline } from "../offline/OfflineContext";
import { compareActivity, type ActivityFilter } from "./activityPages";
import { useActivityHistory } from "./useActivitySource";

export function useActivityPageModel() {
  const { account, groups, openAddExpense } = useAppShell();
  const { isOnline, pendingDrafts, syncing, syncNow, retryNeedsReviewDraft, discardDraft } =
    useOffline();
  const { undoImportJob } = useAuth();
  const [legacy, setLegacy] = useState<ImportJobSummary[]>([]);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const history = useActivityHistory(account.uid);
  const { expenses, settlements, imports } = history;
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
          history.replaceImport(result.job);
          setLegacy((rows) =>
            rows.map((row) => (row.importId === result.job.importId ? result.job : row)),
          );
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
    const missing = ids.filter((id) => !requested.current.has(id));
    for (let i = 0; i < missing.length; i += 60) {
      const batch = missing.slice(i, i + 60);
      batch.forEach((id) => requested.current.add(id));
      void callBackend<string[], unknown>("getLegacyImportActivity", batch)
        .then((data) => {
          const jobs = importJobSummarySchema.array().parse(data);
          setLegacy((previous) => previous.concat(jobs));
        })
        .catch(() => {
          batch.forEach((id) => requested.current.delete(id));
          setUndoError("Could not load earlier imports.");
        });
    }
  }, [legacyIds, isOnline]);
  const visibleLegacy = new Set<string>(JSON.parse(legacyIds));
  const jobs = [
    ...imports,
    ...legacy.filter(
      (j) => visibleLegacy.has(j.importId) && !imports.some((i) => i.importId === j.importId),
    ),
  ];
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
  ].sort(compareActivity);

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
    loading: history.loading,
    loadingMore: history.loadingMore,
    loadError: history.loadError,
    reopen: history.reopen,
    period: history.period,
    canLoadMore: history.canLoadMore,
    truncated: history.truncated,
    loadMore: history.loadMore,
    replaceExpense: history.replaceExpense,
    replaceSettlement: history.replaceSettlement,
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
