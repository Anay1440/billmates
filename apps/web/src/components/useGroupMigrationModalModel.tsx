import type {
  ExportAccountDataInput,
  GroupMember,
  GroupSummary,
  ImportJobSummary,
  ImportParticipantMapping,
  ImportPreviewResult,
} from "@billmates/schemas";
import { useEffect, useState } from "react";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { mergeImportParticipants } from "./GroupMigrationModalShared";
import { downloadExportResult } from "../utils/exportDownload";

export function useGroupMigrationModalModel({
  group,
  members,
  isActiveMember,
  initialResumeJob,
  onImported,
}: {
  group: GroupSummary | null;
  members: readonly GroupMember[];
  isActiveMember: boolean;
  initialResumeJob?: ImportJobSummary | null;
  onImported?: (message: string) => void;
}) {
  const { previewImport, createImportJob, processImportJob, exportAccountData } = useAuth();

  const [fileName, setFileName] = useState<string>("");
  const [content, setContent] = useState<string>("");
  const [participantMappings, setParticipantMappings] = useState<Record<string, ImportParticipantMapping>>(
    {},
  );
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [participants, setParticipants] = useState<ImportPreviewResult["unresolvedParticipants"]>([]);
  const [settingsChanged, setSettingsChanged] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [activeJob, setActiveJob] = useState<ImportJobSummary | null>(initialResumeJob ?? null);
  const [assumeSinglePayer, setAssumeSinglePayer] = useState(true);
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState<ExportAccountDataInput["format"] | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setExportStatus(null);
    if (initialResumeJob) {
      setActiveJob(initialResumeJob);
    }
  }, [group?.groupId, initialResumeJob]);

  if (!group) return null;

  const activeMembers = members.filter((m) => m.status === "active");

  async function runPreview(nextContent = content, nextMappings = participantMappings, initial = false) {
    if (!group || !nextContent.trim()) {
      setError("Choose a CSV or JSON file first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await previewImport({
        groupId: group.groupId,
        format: "auto",
        content: nextContent,
        assumeSinglePayer,
        participantMappings: nextMappings,
      });
      setPreview(result);
      setSettingsChanged(false);
      if (initial) {
        setParticipants(result.unresolvedParticipants);
        setReviewing(result.format !== "splitwise_csv" && !result.unresolvedParticipants.length);
      } else {
        setParticipants((previous) => mergeImportParticipants(previous, result.unresolvedParticipants));
        setReviewing(true);
      }
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleFilePicked(file: File | null) {
    if (!file) return;
    setSuccess(false);
    setFileName(file.name);
    setPreview(null);
    setActiveJob(null);
    setParticipantMappings({});
    setError(null);
    setContent("");
    setBusy(true);
    try {
      const text = await file.text();
      setContent(text);
      await runPreview(text, {}, true);
    } catch {
      setError("Could not read the file. Choose it again.");
    } finally {
      setBusy(false);
    }
  }

  function handleMappingChange(rawName: string, mapping: ImportParticipantMapping | null) {
    const next = { ...participantMappings };
    if (mapping === null) {
      delete next[rawName];
    } else {
      next[rawName] = mapping;
    }
    setParticipantMappings(next);
    setSettingsChanged(true);
  }

  function finish(job: ImportJobSummary) {
    if (job.failedCount || (!job.importedCount && !job.replayedCount)) {
      setActiveJob(job);
      return;
    }
    setSuccess(true);
    setActiveJob(null);
    setPreview(null);
    setParticipantMappings({});
    setFileName("");
    setContent("");
    onImported?.("Imported successfully");
  }

  async function runJobLoop(importId: string) {
    for (;;) {
      const res = await processImportJob({ importId, maxRows: 25 });
      if (res.done) return finish(res.job);
      setActiveJob(res.job);
    }
  }

  async function handleCommitImport() {
    if (!group || !preview || !reviewing || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createImportJob({
        groupId: group.groupId,
        format: preview.format,
        content,
        assumeSinglePayer,
        participantMappings,
        importId: preview.importId,
        ...(fileName.trim() ? { fileName: fileName.trim() } : {}),
      });
      setPreview(null);
      setActiveJob(created.job);
      if (created.job.status === "completed") finish(created.job);
      else {
        await runJobLoop(created.job.importId);
      }
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleResumeJob() {
    if (!activeJob) return;
    setBusy(true);
    setError(null);
    try {
      await runJobLoop(activeJob.importId);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(format: ExportAccountDataInput["format"]) {
    if (!group) return;
    setExportBusy(format);
    setExportStatus(null);
    setError(null);
    try {
      const result = await exportAccountData({
        groupId: group.groupId,
        format,
      });
      downloadExportResult(result);
      setExportStatus(
        `Exported ${result.counts.expenses} expense(s) and ${result.counts.settlements} repayment(s) to ${result.fileName}.`,
      );
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setExportBusy(null);
    }
  }

  return {
    group,
    isActiveMember,
    fileName,
    participantMappings,
    preview,
    participants,
    reviewing,
    editSetup: () => {
      setError(null);
      setReviewing(false);
    },
    cancelPreview: () => {
      setPreview(null);
      setError(null);
      setFileName("");
      setContent("");
      setParticipantMappings({});
    },
    activeJob,
    assumeSinglePayer,
    setAssumeSinglePayer: (checked: boolean) => {
      setSettingsChanged(true);
      setAssumeSinglePayer(checked);
    },
    success,
    busy,
    exportBusy,
    exportStatus,
    error,
    activeMembers,
    reviewRows: () => {
      if (settingsChanged) return runPreview();
      setReviewing(true);
    },
    handleFilePicked,
    handleMappingChange,
    handleCommitImport,
    handleResumeJob,
    handleExport,
  };
}
export type GroupMigrationModalModel = NonNullable<ReturnType<typeof useGroupMigrationModalModel>>;
