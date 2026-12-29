import { useEffect, useRef, useState } from "react";
import { offlineDb } from "../offline/db";
import type { useExpenseReset } from "./useExpenseReset";

type State = ReturnType<typeof useExpenseReset>;
const keys = [
  "scopeType",
  "selectedGroupId",
  "description",
  "amount",
  "currency",
  "expenseDate",
  "category",
  "categoryManual",
  "customCategoryInput",
  "tagsInput",
  "splitMethod",
  "multiPayer",
  "payerId",
  "contributionsInput",
  "participantIds",
  "standaloneFriendIds",
  "exactInput",
  "percentInput",
  "weightInput",
  "items",
  "discountInput",
  "taxInput",
  "tipInput",
  "repeatEnabled",
  "repeatFrequency",
  "repeatFirstDate",
  "repeatEndDate",
  "repeatTimeZone",
  "schedulePaused",
  "selectedFiles",
  "retryKey",
] as const satisfies readonly (keyof State)[];
type Draft = Pick<State, (typeof keys)[number]>;
function capture(state: State) {
  return Object.fromEntries(keys.map((k) => [k, state[k]])) as Draft;
}
function restore(state: State, draft: Draft) {
  for (const k of keys) {
    const setter = ("set" + k[0]!.toUpperCase() + k.slice(1)) as keyof State;
    (state[setter] as (v: Draft[typeof k]) => void)(draft[k]);
  }
}

export function useUnfinishedExpense(state: State) {
  const { accountUid: uid, editingExpense, editingSchedule, editingDraft, duplicateSource } = state;
  const key = JSON.stringify([
    uid,
    editingExpense?.expenseId,
    editingExpense?.version,
    editingSchedule?.scheduleId,
    editingSchedule?.updatedAt,
    editingDraft?.localId,
    duplicateSource?.expenseId,
    state.initialGroupId,
    state.initialScopeType,
    state.initialCounterpartyId,
  ]);
  const [draftReady, ready] = useState(false);
  const [destinationChanged, setDestinationChanged] = useState(false);
  const [restored, setRestored] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const baseline = useRef<string | null>(null);
  const saved = useRef(false);
  const last = useRef("");
  const data = capture(state);
  const signature = JSON.stringify(data);
  function beginChange() {
    baseline.current ??= signature;
  }
  const dirty = restored || (baseline.current !== null && baseline.current !== signature);
  function failed() {
    setStorageError("Couldn’t store this draft locally. Keep editing or discard your changes.");
  }
  useEffect(() => {
    let active = true;
    if (editingDraft) {
      ready(true);
      return;
    }
    void offlineDb.unfinished
      .get(key)
      .then((record) => {
        if (!active) return;
        if (record?.uid === uid) {
          restore(state, record.data as Draft);
          setRestored(true);
        }
        ready(true);
      })
      .catch(() => {
        if (active) {
          failed();
          ready(true);
        }
      });
    return () => {
      active = false;
    };
  }, [key]);
  const store = () => offlineDb.unfinished.put({ key, uid, data });
  useEffect(() => {
    if (!draftReady || saved.current || editingDraft || last.current === signature) return;
    if (dirty) {
      last.current = signature;
      void store().catch(failed);
    } else if (last.current) {
      last.current = "";
      void offlineDb.unfinished.delete(key).catch(failed);
    }
  });
  const remove = () => offlineDb.unfinished.delete(key);
  const discardUnfinished = async () => {
    saved.current = true;
    try {
      await remove();
      state.onClose();
    } catch {
      saved.current = false;
      failed();
    }
  };
  const keepDraft = async () => {
    try {
      await store();
      state.onClose();
    } catch {
      failed();
    }
  };
  function onClose() {
    if (saved.current) return state.onClose();
    if (state.submitting) return;
    if (dirty && !editingDraft) void store().catch(failed);
    state.onClose();
  }
  const onSaved: State["onSaved"] = (expense, operationId) => {
    saved.current = true;
    if (!editingDraft) void remove().catch(failed);
    state.onSaved?.(expense, operationId);
  };
  return {
    ...state,
    draftReady,
    restored,
    preserveAllocation: !destinationChanged && Boolean(restored || duplicateSource),
    setDestinationChanged,
    beginChange,
    storageError,
    discardUnfinished,
    keepDraft,
    onClose,
    onSaved,
  };
}
