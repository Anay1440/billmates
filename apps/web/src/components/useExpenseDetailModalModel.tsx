import {
  expenseAttachmentSchema,
  expenseCommentSchema,
  expenseRevisionSchema,
  type ExpenseAttachmentRecord,
  type ExpenseCommandResult,
  type ExpenseCommentRecord,
  type ExpenseRecord,
  type ExpenseRevision,
} from "@billmates/schemas";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { getServices } from "../firebase";
import { createPersonLabeler } from "../common/ledgerNames";
import { useBackDismiss } from "../common/useBackDismiss";
import { usePictures } from "../common/usePictures";
import { parseItemizedSplitDetails } from "../utils/itemizedDetails";

export function useExpenseDetailModalModel({
  expense,
  accountUid,
  claimedGuestIds,
  members = [],
  isActiveGroupMember,
  groupArchived,
  onClose,
  onEdit,
  onDeleted,
}: {
  expense: ExpenseRecord | null;
  accountUid: string;
  claimedGuestIds: readonly string[];
  members?: readonly {
    personId: string;
    uid: string | null;
    displayName?: string;
  }[];
  isActiveGroupMember: boolean;
  groupArchived: boolean;
  onClose: () => void;
  onEdit: (expense: ExpenseRecord) => void;
  onDeleted?: (result: ExpenseCommandResult) => void;
}) {
  const { firebaseUser, deleteExpense, addComment, deleteAttachment } = useAuth();
  function profileId(personId: string) {
    if (claimedGuestIds.includes(personId)) return accountUid;
    if (personId.startsWith("guest_")) {
      return members.find((member) => member.personId === personId)?.uid ?? "";
    }
    return personId;
  }
  const pictures = usePictures(
    expense && expense.splitMethod !== "imported_net"
      ? expense.participants.map((p) => profileId(p.personId))
      : [],
  );
  const [revisions, setRevisions] = useState<ExpenseRevision[]>([]);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [comments, setComments] = useState<ExpenseCommentRecord[]>([]);
  const [attachments, setAttachments] = useState<ExpenseAttachmentRecord[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [openingAttachmentId, setOpeningAttachmentId] = useState<string | null>(null);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(() => `del_${Date.now()}`);
  const [panel, setPanel] = useState<"Overview" | "Items" | "History" | "Discussion" | "Receipts">("Overview");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPanel("Overview");
  }, [expense?.expenseId]);

  useEffect(() => {
    dialogRef.current?.scrollTo(0, 0);
  }, [panel]);

  useEffect(() => {
    if (!expense) {
      setRevisions([]);
      setComments([]);
      setAttachments([]);
      return;
    }
    setRevisionsLoading(true);
    setConfirmOpen(false);
    setDeleteError(null);
    setCommentError(null);
    setAttachmentError(null);
    setRetryKey(`del_${expense.expenseId}_v${expense.version}_${Date.now()}`);

    const { db } = getServices();
    const revRef = collection(db, "expenses", expense.expenseId, "revisions");
    const cmtRef = collection(db, "expenses", expense.expenseId, "comments");
    const attRef = collection(db, "expenses", expense.expenseId, "attachments");
    const useActiveGroupQuery = expense.scopeType === "group" && isActiveGroupMember;

    const revQuery = useActiveGroupQuery
      ? query(revRef, orderBy("version", "asc"))
      : query(revRef, where("authorizedUids", "array-contains", accountUid), orderBy("version", "asc"));
    const cmtQuery = useActiveGroupQuery
      ? query(cmtRef, orderBy("createdAt", "asc"))
      : query(cmtRef, where("authorizedUids", "array-contains", accountUid), orderBy("createdAt", "asc"));
    const attQuery = useActiveGroupQuery
      ? query(attRef, orderBy("createdAt", "asc"))
      : query(attRef, where("authorizedUids", "array-contains", accountUid), orderBy("createdAt", "asc"));

    const unsubRevs = onSnapshot(
      revQuery,
      (snap) => {
        const loaded: ExpenseRevision[] = [];
        for (const docSnap of snap.docs) {
          const parsed = expenseRevisionSchema.safeParse(docSnap.data());
          if (parsed.success) loaded.push(parsed.data);
        }
        setRevisions(loaded);
        setRevisionsLoading(false);
      },
      () => {
        setRevisionsLoading(false);
      },
    );
    const unsubComments = onSnapshot(cmtQuery, (snap) => {
      const loaded: ExpenseCommentRecord[] = [];
      for (const docSnap of snap.docs) {
        const parsed = expenseCommentSchema.safeParse(docSnap.data());
        if (parsed.success) loaded.push(parsed.data);
      }
      setComments(loaded);
    });
    const unsubAttachments = onSnapshot(attQuery, (snap) => {
      const loaded: ExpenseAttachmentRecord[] = [];
      for (const docSnap of snap.docs) {
        const parsed = expenseAttachmentSchema.safeParse(docSnap.data());
        if (parsed.success) loaded.push(parsed.data);
      }
      setAttachments(loaded);
    });

    return () => {
      unsubRevs();
      unsubComments();
      unsubAttachments();
    };
  }, [expense, accountUid, isActiveGroupMember]);

  useBackDismiss(Boolean(expense), onClose);
  useBackDismiss(Boolean(expense) && panel !== "Overview", () => setPanel("Overview"));

  useEffect(() => {
    if (!expense || confirmOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (panel !== "Overview") setPanel("Overview");
        else onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expense, confirmOpen, onClose, panel]);

  if (!expense) return null;

  const canModify =
    expense.status === "active" &&
    !groupArchived &&
    (expense.scopeType === "personal"
      ? expense.createdBy === accountUid
      : expense.scopeType === "standalone"
        ? expense.authorizedUids.includes(accountUid) ||
          expense.participantIds.some((id) => id === accountUid || claimedGuestIds.includes(id))
        : isActiveGroupMember);
  const latestRevision = revisions[revisions.length - 1];
  const latestComment = comments[comments.length - 1];
  const itemizedDetails = parseItemizedSplitDetails(expense);
  const isSelf = (personId: string) => personId === accountUid || claimedGuestIds.includes(personId);
  const namePool = [
    ...members.map((m) => m.displayName).filter((name): name is string => Boolean(name)),
    expense.createdByName,
    ...expense.participants.map((p) => p.displayName),
    ...revisions.flatMap((r) => [
      ...(r.before?.participants.map((p) => p.displayName) ?? []),
      ...r.after.participants.map((p) => p.displayName),
    ]),
    ...comments.map((c) => c.authorName),
    ...attachments.map((a) => a.uploadedByName),
  ];
  const personLabel = createPersonLabeler(namePool, isSelf, "you");
  const personLabelCapital = createPersonLabeler(namePool, isSelf, "You");

  async function handleConfirmDelete() {
    if (!expense) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deleteExpense({
        expenseId: expense.expenseId,
        expectedVersion: expense.version,
        retryKey,
      });
      setConfirmOpen(false);
      onDeleted?.(result);
      onClose();
    } catch (err) {
      setDeleteError(formatFirebaseError(err));
    } finally {
      setDeleting(false);
    }
  }

  async function handleAddComment(event: FormEvent) {
    event.preventDefault();
    if (!expense || !commentBody.trim()) return;
    setCommentBusy(true);
    setCommentError(null);
    try {
      await addComment({
        expenseId: expense.expenseId,
        body: commentBody.trim(),
      });
      setCommentBody("");
    } catch (err) {
      setCommentError(formatFirebaseError(err));
    } finally {
      setCommentBusy(false);
    }
  }

  async function handleOpenAttachment(att: ExpenseAttachmentRecord) {
    if (!firebaseUser) return;
    setAttachmentError(null);
    setOpeningAttachmentId(att.attachmentId);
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
    } finally {
      setOpeningAttachmentId(null);
    }
  }

  async function handleDeleteAttachment(att: ExpenseAttachmentRecord) {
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
      setDeletingAttachmentId(null);
    }
  }

  return {
    expense,
    accountUid,
    claimedGuestIds,
    onClose,
    onEdit,
    deleteAttachment,
    profileId,
    pictures,
    revisions,
    revisionsLoading,
    comments,
    attachments,
    commentBody,
    setCommentBody,
    commentBusy,
    commentError,
    attachmentError,
    openingAttachmentId,
    deletingAttachmentId,
    confirmOpen,
    setConfirmOpen,
    deleting,
    deleteError,
    panel,
    setPanel,
    dialogRef,
    canModify,
    latestRevision,
    latestComment,
    itemizedDetails,
    isSelf,
    personLabel,
    personLabelCapital,
    handleConfirmDelete,
    handleAddComment,
    handleOpenAttachment,
    handleDeleteAttachment,
  };
}
export type ExpenseDetailModalModel = NonNullable<ReturnType<typeof useExpenseDetailModalModel>>;
