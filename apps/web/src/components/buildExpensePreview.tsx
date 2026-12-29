import { resolveMap, resolveMoney, prepareItems } from "../utils/expenseInputs";
import { getCurrencyDefinition } from "@billmates/core";
import { BUILT_IN_CATEGORIES } from "@billmates/schemas";
import { expenseReceiptHandlers } from "./expenseReceiptHandlers";
import { previewExpense } from "../utils/expenseSplit";
import { createPersonLabeler } from "../common/ledgerNames";
import { createUuid } from "../common/retryKey";
import type { useExpensePeople } from "./useExpensePeople";

export function buildExpensePreview(state: ReturnType<typeof useExpensePeople>) {
  const {
    accountUid,
    claimedGuestIds,
    customCategories,
    groups,
    editingExpense,
    scopeType,
    selectedGroupId,
    amount,
    currency,
    category,
    customCategoryInput,
    tagsInput,
    groupMembers,
    splitMethod,
    multiPayer,
    payerId,
    setPayerId,
    setMultiPayer,
    contributionsInput,
    participantIds,
    setParticipantIds,
    standalonePool,
    standaloneFriendIds,
    setStandaloneFriendIds,
    exactInput,
    percentInput,
    weightInput,
    items,
    setItems,
    discountInput,
    taxInput,
    tipInput,
    repeatEnabled,
    repeatFrequency,
    selectedFiles,
    existingAttachments,
    peoplePool,
  } = state;

  const activeGroup =
    scopeType === "group" ? (groups.find((g) => g.groupId === selectedGroupId) ?? null) : null;

  const involvesFormerMember =
    Boolean(editingExpense) &&
    editingExpense?.scopeType === "group" &&
    editingExpense.participantIds.some((pid) =>
      groupMembers.some((m) => m.personId === pid && m.status === "former"),
    );
  const isImportedNet = editingExpense?.splitMethod === "imported_net";
  const descriptiveOnly = involvesFormerMember || isImportedNet;

  const currencyDef = getCurrencyDefinition(currency);
  const orderedSelectedIds = peoplePool.map((m) => m.personId).filter((id) => participantIds.includes(id));

  const savedMethod =
    (editingExpense ?? state.duplicateSource)?.splitMethod ??
    state.editingSchedule?.splitMethod ??
    state.editingDraft?.payload.splitMethod;
  // Missing rows in a saved Shares split were explicitly excluded.
  const defaultShares = savedMethod === "shares" ? "0" : "1";
  const ids = peoplePool.map((p) => p.personId);
  const normalizedAmount = resolveMoney(amount, currency);
  const normalizedExact=resolveMap(exactInput,currency);
  const prepared = prepareItems(items, currency);
  const input = {
    currency,
    amount: normalizedAmount,
    scopeType,
    accountUid,
    people: ids,
    selected: orderedSelectedIds,
    splitMethod,
    multiPayer,
    payerId,
    contributionsInput: resolveMap(contributionsInput, currency),
    exactInput: normalizedExact,
    percentInput,
    weightInput: Object.fromEntries(
      peoplePool.map(({ personId }) => [personId, weightInput[personId] ?? defaultShares]),
    ),
    items: prepared.lines,
    adjustmentRates: Object.fromEntries(
      Object.entries({ discount: discountInput, tax: taxInput, tip: tipInput }).filter(([, v]) =>
        v.endsWith("%"),
      ),
    ),
    discountInput: prepared.adjustment(discountInput),
    taxInput: prepared.adjustment(taxInput),
    tipInput: prepared.adjustment(tipInput),
  };
  const { allocation, previewResult, paymentTotal, payments } = previewExpense(input);
  const unavailableCopy =
    state.preserveAllocation &&
    state.duplicateSource &&
    state.duplicateSource.scopeType === scopeType &&
    state.duplicateSource.groupId === (scopeType === "group" ? selectedGroupId : null) &&
    state.duplicateSource.participantIds.some((id) => !ids.includes(id));
  const splitError = unavailableCopy
    ? "Some people in the original expense are unavailable. Choose a new destination."
    : !descriptiveOnly && !previewResult.ok
      ? previewResult.message
      : null;
  const invalidSplit = splitError !== null;

  const isMe = (personId: string): boolean => personId === accountUid || claimedGuestIds.includes(personId);

  const selectedFriendIds =
    scopeType === "standalone"
      ? standalonePool.map((p) => p.personId).filter((id) => !isMe(id) && standaloneFriendIds.includes(id))
      : [];
  const hasMultipleStandaloneFriends = scopeType === "standalone" && selectedFriendIds.length > 1;

  function toggleParticipant(personId: string) {
    const next = participantIds.includes(personId)
      ? participantIds.filter((id) => id !== personId)
      : [...participantIds, personId];
    setParticipantIds(next);
  }

  function toggleStandaloneFriend(friendPersonId: string) {
    const hasFriend = standaloneFriendIds.includes(friendPersonId);
    const nextFriends = hasFriend
      ? standaloneFriendIds.filter((id) => id !== friendPersonId)
      : [...standaloneFriendIds, friendPersonId];
    setStandaloneFriendIds(nextFriends);
    const next = hasFriend
      ? participantIds.filter((id) => id !== friendPersonId)
      : Array.from(new Set([...participantIds, friendPersonId]));
    setParticipantIds(next);
    if (hasFriend) {
      setItems((prev) =>
        prev.map((row) => ({
          ...row,
          participantIds: row.participantIds.filter((id) => id !== friendPersonId),
        })),
      );
    }
    const nextFriendCount = nextFriends.filter((id) => !isMe(id)).length;
    if (nextFriendCount > 1) {
      setMultiPayer(false);
      setPayerId(accountUid);
    } else if (hasFriend && payerId === friendPersonId) {
      setMultiPayer(false);
      setPayerId(accountUid);
    }
  }

  function addItemRow() {
    setItems((prev) => [
      ...prev,
      {
        key: createUuid(),
        description: "",
        amount: "",
        participantIds: peoplePool.map((p) => p.personId),
      },
    ]);
  }

  const allCategoryOptions = Array.from(new Set([...BUILT_IN_CATEGORIES, ...customCategories]));

  const effectiveCategory = category === "__custom__" ? customCategoryInput.trim() || "General" : category;

  const parsedTags = tagsInput
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  const detailNotes: string[] = [effectiveCategory];
  const extraNotes: string[] = [];

  if (parsedTags.length > 0) {
    detailNotes.push(`${parsedTags.length} tag(s)`);
  }
  if (repeatEnabled) {
    extraNotes.push(`Repeats ${repeatFrequency}`);
  }
  const totalReceiptCount = existingAttachments.length + selectedFiles.length;
  if (totalReceiptCount > 0) {
    extraNotes.push(`${totalReceiptCount} receipt(s)`);
  }
  const personLabel = createPersonLabeler(
    peoplePool.map((p) => p.displayName),
    isMe,
    "You",
  );
  const receiptAuthorLabel = createPersonLabeler(
    [
      ...groupMembers.map((m) => m.displayName),
      ...(editingExpense
        ? [editingExpense.createdByName, ...editingExpense.participants.map((p) => p.displayName)]
        : []),
      ...existingAttachments.map((a) => a.uploadedByName),
    ],
    (personId) => personId === accountUid || claimedGuestIds.includes(personId),
    "you",
  );

  return {
    ...state,
    ...expenseReceiptHandlers(state),
    activeGroup,
    isImportedNet,
    descriptiveOnly,
    currencyDef,
    orderedSelectedIds,
    normalizedAmount,
    normalizedExact,
    prepared,
    weightInput: input.weightInput,
    allocation,
    payments,
    paymentTotal,
    previewResult,
    impact:
      previewResult.ok && scopeType !== "personal" && !descriptiveOnly
        ? (previewResult.payload.contributions?.reduce(
            (sum, p) => sum + (isMe(p.personId) ? p.paidMinor : 0),
            0,
          ) ?? (isMe(payerId) ? previewResult.totalMinor : 0)) -
          previewResult.shares.reduce((sum, p) => sum + (isMe(p.personId) ? p.shareMinor : 0), 0)
        : null,
    splitError,
    invalidSplit,
    hasMultipleStandaloneFriends,
    selectedFriendIds,
    isMe,
    toggleParticipant,
    toggleStandaloneFriend,
    addItemRow,
    allCategoryOptions,
    effectiveCategory,
    parsedTags,
    detailNotes,
    extraNotes,
    personLabel,
    receiptAuthorLabel,
  };
}
