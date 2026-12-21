import { getCurrencyDefinition } from "@billmates/core";
import {
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
  BUILT_IN_CATEGORIES,
  MAX_ATTACHMENT_BYTES,
  type ExpenseAttachmentRecord,
} from "@billmates/schemas";
import { createRetryKey } from "../common/retryKey";
import { formatFirebaseError } from "../context/AuthContext";
import { validateExpenseSplit } from "../utils/expenseSplit";
import { createPersonLabeler } from "../common/ledgerNames";
import { SelectedReceiptFile } from "../common/AddExpenseSheetShared";
import {
  compressReceiptFile,
  isCompressibleReceiptType,
  MAX_RAW_RECEIPT_IMAGE_BYTES,
} from "./receiptCompression";
import type { useExpensePeople } from "./useExpensePeople";

export function buildExpensePreview(state: ReturnType<typeof useExpensePeople>) {
  const {
    accountUid,
    claimedGuestIds,
    customCategories,
    groups,
    editingExpense,
    firebaseUser,
    deleteAttachment,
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
    setSelectedFiles,
    existingAttachments,
    setDeletingAttachmentId,
    setAttachmentError,
    setError,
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

  const previewResult = validateExpenseSplit({
    currency,
    amount,
    scopeType,
    accountUid,
    people: peoplePool.map((p) => p.personId),
    selected: orderedSelectedIds,
    splitMethod,
    multiPayer,
    payerId,
    contributionsInput,
    exactInput,
    percentInput,
    weightInput,
    items,
    discountInput,
    taxInput,
    tipInput,
  });
  const splitError = !descriptiveOnly && !previewResult.ok ? previewResult.message : null;
  const invalidSplit = splitError !== null;

  const isMe = (personId: string): boolean =>
    personId === accountUid || claimedGuestIds.includes(personId);

  const selectedFriendIds =
    scopeType === "standalone"
      ? standalonePool
          .map((p) => p.personId)
          .filter((id) => !isMe(id) && standaloneFriendIds.includes(id))
      : [];
  const hasMultipleStandaloneFriends =
    scopeType === "standalone" && selectedFriendIds.length > 1;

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
      : Array.from(new Set([accountUid, ...participantIds, friendPersonId]));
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
        key: `item_${Date.now()}_${prev.length}`,
        description: "",
        amount: "",
        participantIds:
          orderedSelectedIds.length > 0 ? orderedSelectedIds : peoplePool.map((p) => p.personId),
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

  async function handleOpenAttachment(att: ExpenseAttachmentRecord) {
    if (!firebaseUser) return;
    setAttachmentError(null);
    try {
      const token = await firebaseUser.getIdToken();
      const response = await fetch(
        `/api/attachments/${encodeURIComponent(att.expenseId)}/${encodeURIComponent(att.attachmentId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!response.ok) {
        throw new Error("Could not open receipt.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setAttachmentError(formatFirebaseError(err));
    }
  }

  async function handleDeleteExistingAttachment(att: ExpenseAttachmentRecord) {
    setAttachmentError(null);
    setDeletingAttachmentId(att.attachmentId);
    try {
      await deleteAttachment({
        expenseId: att.expenseId,
        attachmentId: att.attachmentId,
      });
    } catch (err) {
      setAttachmentError(formatFirebaseError(err));
    } finally {
      setDeletingAttachmentId((prev) => (prev === att.attachmentId ? null : prev));
    }
  }

  async function handleReceiptFilesPicked(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const next: SelectedReceiptFile[] = [];
    for (const file of Array.from(fileList)) {
      if (!(ALLOWED_ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(file.type)) {
        setError(`Unsupported file "${file.name}". Use JPEG, PNG, WebP, GIF or PDF.`);
        return;
      }
      const compressible = isCompressibleReceiptType(file.type);
      const preLimit = compressible ? MAX_RAW_RECEIPT_IMAGE_BYTES : MAX_ATTACHMENT_BYTES;
      if (file.size > preLimit) {
        setError(
          compressible
            ? `"${file.name}" exceeds the 25 MB image limit.`
            : `"${file.name}" exceeds the 10 MB receipt limit.`,
        );
        return;
      }
      const processed = await compressReceiptFile(file);
      if (processed.blob.size > MAX_ATTACHMENT_BYTES) {
        setError(`"${file.name}" exceeds the 10 MB receipt limit.`);
        return;
      }
      next.push({
        uploadId: createRetryKey(),
        fileName: processed.fileName,
        contentType: processed.contentType,
        blob: processed.blob,
      });
    }
    setError(null);
    setSelectedFiles((prev) => [...prev, ...next].slice(0, 5));
  }

  return {
    ...state,
    activeGroup,
    isImportedNet,
    descriptiveOnly,
    currencyDef,
    orderedSelectedIds,
    previewResult,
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
    handleOpenAttachment,
    handleDeleteExistingAttachment,
    handleReceiptFilesPicked,
  };
}
