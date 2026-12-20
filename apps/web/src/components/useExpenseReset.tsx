import { type CurrencyCode } from "@billmates/core";
import { useEffect, useRef } from "react";
import { createRetryKey } from "../common/retryKey";
import { localExpenseTime } from "../common/expenseTime";
import { formatMinorInput } from "../common/AddExpenseSheetShared";
import type { useExpenseState } from "./useExpenseState";

export function useExpenseReset(state: ReturnType<typeof useExpenseState>) {
  const {
    open,
    accountUid,
    defaultCurrency,
    groups,
    initialGroupId,
    initialScopeType,
    initialCounterpartyId,
    editingExpense,
    editingDraft,
    editingSchedule,
    setPanel,
    setScopeType,
    setSelectedGroupId,
    setDescription,
    setAmount,
    setCurrency,
    setExpenseDate,
    setCategory,
    setCustomCategoryInput,
    setTagsInput,
    setSplitMethod,
    setMultiPayer,
    setPayerId,
    setContributionsInput,
    setParticipantIds,
    setStandaloneFriendIds,
    setExactInput,
    setPercentInput,
    setWeightInput,
    setItems,
    setDiscountInput,
    setTaxInput,
    setTipInput,
    setRepeatEnabled,
    setRepeatFrequency,
    setRepeatFirstDate,
    setRepeatEndDate,
    setRepeatTimeZone,
    setSchedulePaused,
    setSelectedFiles,
    setRetryKey,
    setError,
    standalonePool,
  } = state;
  const initialized = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      initialized.current = null;
      return;
    }
    // Live account and directory refreshes must not erase an in-progress draft.
    const key = JSON.stringify([
      accountUid,
      editingExpense?.expenseId,
      editingDraft?.localId,
      editingSchedule?.scheduleId,
      initialScopeType,
      initialGroupId,
      initialCounterpartyId,
    ]);
    if (initialized.current === key) return;
    initialized.current = key;
    setPanel("Expense");
    setError(null);
    setRetryKey(createRetryKey());

    if (editingExpense) {
      setScopeType(editingExpense.scopeType);
      setSelectedGroupId(editingExpense.groupId ?? "");
      setDescription(editingExpense.description);
      setCurrency(editingExpense.currency);
      setAmount(formatMinorInput(editingExpense.totalMinor, editingExpense.currency));
      setExpenseDate(localExpenseTime(editingExpense.expenseDate));
      setCategory(editingExpense.category || "General");
      setCustomCategoryInput("");
      setTagsInput(editingExpense.tags.join(", "));
      setSplitMethod(editingExpense.splitMethod === "imported_net" ? "equal" : editingExpense.splitMethod);

      const payers = editingExpense.participants.filter((p) => p.paidMinor > 0);
      setMultiPayer(payers.length > 1);
      setPayerId(payers[0]?.personId ?? accountUid);
      const contribMap: Record<string, string> = {};
      const exactMap: Record<string, string> = {};
      for (const p of editingExpense.participants) {
        contribMap[p.personId] = formatMinorInput(p.paidMinor, editingExpense.currency);
        exactMap[p.personId] = formatMinorInput(p.shareMinor, editingExpense.currency);
      }
      setContributionsInput(contribMap);
      setExactInput(exactMap);

      const details = editingExpense.splitDetails ?? {};
      setParticipantIds(
        editingExpense.splitMethod === "equal" && Array.isArray(details.participantIds)
          ? details.participantIds
          : editingExpense.participantIds,
      );
      setStandaloneFriendIds(
        editingExpense.scopeType === "standalone"
          ? Array.from(new Set(editingExpense.participantIds.filter((id) => id !== accountUid)))
          : [],
      );
      const pctMap: Record<string, string> = {};
      if (Array.isArray(details.percentageShares)) {
        for (const row of details.percentageShares as Array<{
          personId?: string;
          percent?: number;
        }>) {
          if (row.personId && typeof row.percent === "number") {
            pctMap[row.personId] = String(row.percent);
          }
        }
      }
      setPercentInput(pctMap);

      const wtMap: Record<string, string> = {};
      if (Array.isArray(details.weightedShares)) {
        for (const row of details.weightedShares as Array<{
          personId?: string;
          weight?: number;
        }>) {
          if (row.personId && typeof row.weight === "number") {
            wtMap[row.personId] = String(row.weight);
          }
        }
      }
      setWeightInput(wtMap);

      if (editingExpense.splitMethod === "itemized" && Array.isArray(details.items)) {
        setItems(
          (
            details.items as Array<{
              description?: string;
              amountMinor?: number;
              participantIds?: string[];
            }>
          ).map((it, idx) => ({
            key: `edit_item_${idx}`,
            description: it.description ?? "",
            amount: formatMinorInput(it.amountMinor ?? 0, editingExpense.currency),
            participantIds: it.participantIds ?? [],
          })),
        );
        setDiscountInput(
          formatMinorInput(
            typeof details.discountMinor === "number" ? details.discountMinor : 0,
            editingExpense.currency,
          ),
        );
        setTaxInput(
          formatMinorInput(
            typeof details.taxMinor === "number" ? details.taxMinor : 0,
            editingExpense.currency,
          ),
        );
        setTipInput(
          formatMinorInput(
            typeof details.tipMinor === "number" ? details.tipMinor : 0,
            editingExpense.currency,
          ),
        );
      } else {
        setItems([]);
        setDiscountInput("0");
        setTaxInput("0");
        setTipInput("0");
      }
      setRepeatEnabled(false);
      setSelectedFiles([]);
      return;
    }

    if (editingSchedule) {
      setScopeType(editingSchedule.scopeType);
      setSelectedGroupId(editingSchedule.groupId ?? "");
      setDescription(editingSchedule.description);
      setCurrency(editingSchedule.currency);
      setAmount(formatMinorInput(editingSchedule.amountMinor, editingSchedule.currency));
      setCategory(editingSchedule.category || "General");
      setCustomCategoryInput("");
      setTagsInput(editingSchedule.tags.join(", "));
      setSplitMethod(editingSchedule.splitMethod);

      const contribs = editingSchedule.contributions ?? [];
      setMultiPayer(contribs.length > 1);
      setPayerId(editingSchedule.payerId ?? contribs[0]?.personId ?? accountUid);
      setContributionsInput(
        Object.fromEntries(
          contribs.map((c) => [c.personId, formatMinorInput(c.paidMinor, editingSchedule.currency)]),
        ),
      );
      setParticipantIds(
        editingSchedule.splitMethod === "equal" && editingSchedule.equalShareIds?.length
          ? editingSchedule.equalShareIds
          : editingSchedule.splitMethod === "exact" && editingSchedule.exactShares?.length
            ? editingSchedule.exactShares.map((row) => row.personId)
            : editingSchedule.splitMethod === "percentage" && editingSchedule.percentageShares?.length
              ? editingSchedule.percentageShares.map((row) => row.personId)
              : editingSchedule.splitMethod === "shares" && editingSchedule.weightedShares?.length
                ? editingSchedule.weightedShares.map((row) => row.personId)
                : editingSchedule.participantIds,
      );
      setStandaloneFriendIds(
        editingSchedule.scopeType === "standalone"
          ? Array.from(new Set(editingSchedule.participantIds.filter((id) => id !== accountUid)))
          : [],
      );
      setExactInput(
        Object.fromEntries(
          (editingSchedule.exactShares ?? []).map((row) => [
            row.personId,
            formatMinorInput(row.shareMinor, editingSchedule.currency),
          ]),
        ),
      );
      setPercentInput(
        Object.fromEntries(
          (editingSchedule.percentageShares ?? []).map((row) => [row.personId, String(row.percent)]),
        ),
      );
      setWeightInput(
        Object.fromEntries(
          (editingSchedule.weightedShares ?? []).map((row) => [row.personId, String(row.weight)]),
        ),
      );
      if (editingSchedule.splitMethod === "itemized" && editingSchedule.itemized) {
        setItems(
          editingSchedule.itemized.items.map((it, idx) => ({
            key: `sched_item_${idx}`,
            description: it.description ?? "",
            amount: formatMinorInput(it.amountMinor, editingSchedule.currency),
            participantIds: it.participantIds,
          })),
        );
        setDiscountInput(
          formatMinorInput(editingSchedule.itemized.discountMinor ?? 0, editingSchedule.currency),
        );
        setTaxInput(
          formatMinorInput(editingSchedule.itemized.taxMinor ?? 0, editingSchedule.currency),
        );
        setTipInput(
          formatMinorInput(editingSchedule.itemized.tipMinor ?? 0, editingSchedule.currency),
        );
      } else {
        setItems([]);
        setDiscountInput("0");
        setTaxInput("0");
        setTipInput("0");
      }
      setRepeatEnabled(true);
      setRepeatFrequency(editingSchedule.frequency);
      setRepeatFirstDate(editingSchedule.anchorDate);
      setRepeatEndDate(editingSchedule.endDate ?? "");
      setRepeatTimeZone(editingSchedule.timeZone);
      setSchedulePaused(editingSchedule.status === "paused");
      setSelectedFiles([]);
      return;
    }

    if (editingDraft) {
      const p = editingDraft.payload;
      setScopeType(p.scopeType);
      setSelectedGroupId(p.groupId ?? "");
      setDescription(p.description);
      setCurrency((p.currency ?? defaultCurrency) as CurrencyCode);
      setAmount(p.amountMinor ? formatMinorInput(p.amountMinor, p.currency ?? defaultCurrency) : "");
      setExpenseDate(localExpenseTime(p.expenseDate ?? editingDraft.createdAt));
      setCategory(p.category ?? "General");
      setTagsInput((p.tags ?? []).join(", "));
      setSplitMethod(p.splitMethod ?? "equal");
      setPayerId(p.payerId ?? accountUid);
      const fmt = (n: number) => formatMinorInput(n, p.currency ?? defaultCurrency);
      const draftParticipantIds =
        p.participantIds ??
        (p.exactShares ?? p.percentageShares ?? p.weightedShares)?.map((row) => row.personId) ?? [
          accountUid,
        ];
      setParticipantIds(draftParticipantIds);
      if (p.scopeType === "standalone") {
        const draftIds = new Set<string>(draftParticipantIds);
        for (const row of p.exactShares ?? []) draftIds.add(row.personId);
        for (const row of p.percentageShares ?? []) draftIds.add(row.personId);
        for (const row of p.weightedShares ?? []) draftIds.add(row.personId);
        for (const item of p.itemized?.items ?? []) {
          for (const id of item.participantIds) draftIds.add(id);
        }
        draftIds.delete(accountUid);
        setStandaloneFriendIds(Array.from(draftIds));
      } else {
        setStandaloneFriendIds([]);
      }
      setExactInput(
        Object.fromEntries((p.exactShares ?? []).map((row) => [row.personId, fmt(row.shareMinor)])),
      );
      setPercentInput(
        Object.fromEntries((p.percentageShares ?? []).map((row) => [row.personId, String(row.percent)])),
      );
      setWeightInput(
        Object.fromEntries((p.weightedShares ?? []).map((row) => [row.personId, String(row.weight)])),
      );
      setContributionsInput(
        Object.fromEntries((p.contributions ?? []).map((row) => [row.personId, fmt(row.paidMinor)])),
      );
      setMultiPayer(Boolean(p.contributions?.length));
      setItems(
        (p.itemized?.items ?? []).map((item, i) => ({
          key: "draft_" + i,
          description: item.description ?? "",
          amount: fmt(item.amountMinor),
          participantIds: item.participantIds,
        })),
      );
      setDiscountInput(fmt(p.itemized?.discountMinor ?? 0));
      setTaxInput(fmt(p.itemized?.taxMinor ?? 0));
      setTipInput(fmt(p.itemized?.tipMinor ?? 0));
      setRetryKey(p.retryKey);
      setRepeatEnabled(false);
      setSelectedFiles(
        editingDraft.attachments.map((a) => ({
          uploadId: a.uploadId,
          fileName: a.fileName,
          contentType: a.contentType,
          blob: a.blob,
        })),
      );
      return;
    }

    const nextScope =
      initialScopeType ?? (initialGroupId ? "group" : groups.length > 0 ? "group" : "personal");
    const defaultGroup = initialGroupId ?? groups[0]?.groupId ?? "";
    setScopeType(nextScope);
    setSelectedGroupId(defaultGroup);
    setDescription("");
    setAmount("");
    setExpenseDate(localExpenseTime(new Date().toISOString()));
    setCategory("General");
    setCustomCategoryInput("");
    setTagsInput("");
    setSplitMethod("equal");
    setMultiPayer(false);
    setPayerId(accountUid);
    setContributionsInput({});
    setExactInput({});
    setPercentInput({});
    setWeightInput({});
    setDiscountInput("0");
    setTaxInput("0");
    setTipInput("0");
    setItems([]);
    setRepeatEnabled(false);
    setRepeatFrequency("monthly");
    setRepeatFirstDate(new Date().toISOString().slice(0, 10));
    setRepeatEndDate("");
    setSelectedFiles([]);

    if (nextScope === "standalone") {
      const selected = initialCounterpartyId
        ? [accountUid, initialCounterpartyId]
        : standalonePool.slice(0, 2).map((p) => p.personId);
      setParticipantIds(selected);
      setStandaloneFriendIds(selected.filter((id) => id !== accountUid));
      setCurrency(defaultCurrency);
    } else if (nextScope === "personal") {
      setParticipantIds([accountUid]);
      setStandaloneFriendIds([]);
      setCurrency(defaultCurrency);
    } else {
      setStandaloneFriendIds([]);
    }
  }, [
    open,
    editingExpense,
    editingDraft,
    editingSchedule,
    initialGroupId,
    initialScopeType,
    initialCounterpartyId,
    groups,
    accountUid,
    defaultCurrency,
    standalonePool,
  ]);

  return state;
}
