import { createExpenseInputSchema } from "@billmates/schemas";
import { type FormEvent } from "react";
import { formatFirebaseError } from "../context/AuthContext";
import { uploadReceiptAttachmentBlob } from "../offline/syncEngine";
import { expenseTimestamp } from "../common/expenseTime";
import { isNetworkFailure } from "../common/AddExpenseSheetShared";
import type { buildExpensePreview } from "./buildExpensePreview";

export function buildExpenseSubmit(state: ReturnType<typeof buildExpensePreview>) {
  const {
    editingExpense,
    editingDraft,
    editingSchedule,
    onClose,
    onSaved,
    firebaseUser,
    createExpense,
    editExpense,
    createSchedule,
    updateSchedule,
    pauseSchedule,
    resumeSchedule,
    createAttachmentUpload,
    isOnline,
    queueOfflineExpense,
    discardDraft,
    scopeType,
    description,
    currency,
    expenseDate,
    membersLoading,
    multiPayer,
    payerId,
    repeatEnabled,
    repeatFrequency,
    repeatFirstDate,
    repeatEndDate,
    repeatTimeZone,
    schedulePaused,
    selectedFiles,
    retryKey,
    submitting,
    setSubmitting,
    setError,
    peoplePool,
    activeGroup,
    descriptiveOnly,
    orderedSelectedIds,
    previewResult,
    isMe,
    effectiveCategory,
    parsedTags,
  } = state;
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting || membersLoading) return;
    setError(null);

    if (scopeType === "group" && !activeGroup) {
      setError("Create or select a group first.");
      return;
    }
    if (activeGroup?.archived) {
      setError("This group is archived and read-only.");
      return;
    }
    if (!description.trim()) {
      setError("Enter a short description.");
      return;
    }

    const timestamp = expenseTimestamp(
      expenseDate,
      editingExpense?.expenseDate ?? editingDraft?.payload.expenseDate,
    );
    if (!timestamp) {
      setError("Choose a valid local date and time.");
      return;
    }
    if (editingExpense && descriptiveOnly) {
      setSubmitting(true);
      try {
        const result = await editExpense({
          expenseId: editingExpense.expenseId,
          expectedVersion: editingExpense.version,
          description: description.trim(),
          category: effectiveCategory,
          tags: parsedTags,
          expenseDate: timestamp,
          retryKey,
        });
        onSaved?.(result.expense);
        onClose();
      } catch (err) {
        setError(formatFirebaseError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!previewResult.ok) {
      setError(previewResult.message);
      return;
    }
    const finalTotalMinor = previewResult.totalMinor;

    const contributionsPayload = previewResult.payload.contributions;
    const commonPayload = {
      description: description.trim(),
      amountMinor: finalTotalMinor,
      currency,
      ...previewResult.payload,
      category: effectiveCategory,
      tags: parsedTags,
      expenseDate: timestamp,
      retryKey,
    };

    setSubmitting(true);
    const fullCreatePayload = {
      scopeType,
      groupId: scopeType === "group" ? activeGroup?.groupId : undefined,
      ...commonPayload,
    };

    const computeProvisionalNet = () => {
      if (scopeType === "personal") return 0;
      const myPaid = multiPayer
        ? (contributionsPayload?.find((c) => isMe(c.personId))?.paidMinor ?? 0)
        : isMe(payerId)
          ? finalTotalMinor
          : 0;
      const myShare = previewResult.shares.find((s) => isMe(s.personId))?.shareMinor ?? 0;
      return myPaid - myShare;
    };

    async function savePending() {
      await queueOfflineExpense({
        payload: fullCreatePayload,
        displaySummary: {
          description: commonPayload.description,
          amountMinor: finalTotalMinor,
          currency,
          scopeType,
          groupId: activeGroup?.groupId ?? null,
          groupName: activeGroup?.name ?? null,
          participantNames: orderedSelectedIds.map(
            (pid) => peoplePool.find((p) => p.personId === pid)?.displayName ?? pid,
          ),
          provisionalNetMinor: computeProvisionalNet(),
        },
        files: selectedFiles,
      });
      if (editingDraft) {
        await discardDraft(editingDraft.localId);
      }
      onSaved?.();
      onClose();
      return;
    }

    try {
      if (editingSchedule) {
        if (!isOnline) {
          setError("Updating a recurring schedule requires an internet connection.");
          setSubmitting(false);
          return;
        }
        await updateSchedule({
          scheduleId: editingSchedule.scheduleId,
          description: description.trim(),
          amountMinor: finalTotalMinor,
          currency,
          ...previewResult.payload,
          category: effectiveCategory,
          tags: parsedTags,
          frequency: repeatFrequency,
          endDate: repeatEndDate.trim() || null,
          timeZone: repeatTimeZone,
        });
        const wasPaused = editingSchedule.status === "paused";
        if (schedulePaused !== wasPaused) {
          if (schedulePaused) {
            await pauseSchedule({ scheduleId: editingSchedule.scheduleId });
          } else {
            await resumeSchedule({ scheduleId: editingSchedule.scheduleId });
          }
        }
        onSaved?.();
        onClose();
        return;
      }

      if (!editingExpense && repeatEnabled) {
        if (!isOnline) {
          setError("Creating a recurring schedule requires an internet connection.");
          setSubmitting(false);
          return;
        }
        const schedRes = await createSchedule({
          scopeType,
          groupId: scopeType === "group" ? activeGroup?.groupId : undefined,
          ...commonPayload,
          frequency: repeatFrequency,
          firstDate: repeatFirstDate,
          endDate: repeatEndDate.trim() || undefined,
          timeZone: repeatTimeZone,
        });
        if (schedRes.initialExpense && selectedFiles.length > 0 && firebaseUser) {
          for (const f of selectedFiles) {
            await uploadReceiptAttachmentBlob({
              getIdToken: () => firebaseUser.getIdToken(),
              createAttachmentUpload,
              expenseId: schedRes.initialExpense.expenseId,
              uploadId: f.uploadId,
              fileName: f.fileName,
              contentType: f.contentType,
              blob: f.blob,
            });
          }
        }
        onSaved?.();
        onClose();
        return;
      }

      const parsed = createExpenseInputSchema.safeParse(fullCreatePayload);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Check the expense details.");
        return;
      }
      if (!editingExpense && !isOnline) {
        await savePending();
        return;
      }
      const result = editingExpense
        ? await editExpense({
            expenseId: editingExpense.expenseId,
            expectedVersion: editingExpense.version,
            ...commonPayload,
          })
        : await createExpense(fullCreatePayload);

      if (selectedFiles.length > 0 && firebaseUser) {
        for (const f of selectedFiles) {
          await uploadReceiptAttachmentBlob({
            getIdToken: () => firebaseUser.getIdToken(),
            createAttachmentUpload,
            expenseId: result.expense.expenseId,
            uploadId: f.uploadId,
            fileName: f.fileName,
            contentType: f.contentType,
            blob: f.blob,
          });
        }
      }

      if (editingDraft) {
        await discardDraft(editingDraft.localId);
      }

      onSaved?.(result.expense);
      onClose();
    } catch (err) {
      if (!editingExpense && !editingSchedule && !repeatEnabled && isOnline && isNetworkFailure(err)) {
        await savePending();
      } else {
        setError(formatFirebaseError(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return { ...state, handleSubmit };
}
