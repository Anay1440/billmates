import { type CurrencyCode } from "@billmates/core";
import {
  deleteAccountInputSchema,
  updateProfileInputSchema,
} from "@billmates/schemas";
import type { Accent, AppearanceMode } from "@billmates/themes";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useAppShell } from "../components/AppShell";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useConnections } from "./useConnections";
import { useOffline } from "../offline/OfflineContext";
import { usePwaInstall } from "../common/usePwaInstall";
import { downloadExportResult } from "../utils/exportDownload";
import { sections } from "./SettingsPageShared";

export function useSettingsPageModel() {
  const [params] = useSearchParams();
  const section = sections.find(([id]) => id === params.get("section"))?.[0];
  const navigate = useNavigate();
  const { account, push } = useAppShell();
  const {
    firebaseUser,
    updateProfile,
    signOutUser,
    reauthenticateForDeletion,
    deleteAccount,
    exportAccountData,
  } = useAuth();
  const { pendingDrafts, clearCurrentUserOfflineData } = useOffline();
  const { canInstall, isInstalled, promptInstall } = usePwaInstall();
  const [showInstallSteps, setShowInstallSteps] = useState(false);
  const { accent, appearance, resolvedDark, setAccent, setAppearance } = useTheme();

  const connectionState = useConnections(account.uid, section === "apps");

  const [displayName, setDisplayName] = useState(account.displayName);
  const [username, setUsername] = useState(account.username);
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>(account.defaultCurrency);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [appearanceStatus, setAppearanceStatus] = useState<string | null>(null);

  const [signOutWarnOpen, setSignOutWarnOpen] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [exportBusy, setExportBusy] = useState<"json" | "csv" | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handleExportAccount(format: "json" | "csv") {
    setExportBusy(format);
    setExportStatus(null);
    setExportError(null);
    try {
      const result = await exportAccountData({ format });
      downloadExportResult(result);
      setExportStatus(
        `Exported ${result.counts.groups} group(s), ${result.counts.expenses} expense(s) and ${result.counts.settlements} repayment(s) to ${result.fileName}.`,
      );
    } catch (err) {
      setExportError(formatFirebaseError(err));
    } finally {
      setExportBusy(null);
    }
  }

  async function handleProfileSubmit(event: FormEvent) {
    event.preventDefault();
    setProfileStatus(null);
    setProfileError(null);

    const parsed = updateProfileInputSchema.safeParse({
      displayName,
      username,
      defaultCurrency,
    });
    if (!parsed.success) {
      setProfileError(parsed.error.issues[0]?.message ?? "Check your profile settings.");
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateProfile(parsed.data);
      setUsername(updated.username);
      setProfileStatus("Profile preferences saved.");
    } catch (err) {
      setProfileError(formatFirebaseError(err));
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAccentChange(nextAccent: Accent) {
    setAccent(nextAccent);
    setAppearanceStatus(null);
    try {
      await updateProfile({ themeAccent: nextAccent });
      setAppearanceStatus("Appearance saved.");
    } catch {
      // Local storage keeps the theme applied even if offline.
    }
  }

  async function handleAppearanceChange(nextMode: AppearanceMode) {
    setAppearance(nextMode);
    setAppearanceStatus(null);
    try {
      await updateProfile({ appearanceMode: nextMode });
      setAppearanceStatus("Appearance saved.");
    } catch {
      // Local storage keeps the mode applied even if offline.
    }
  }

  async function handleSignOut() {
    if (pendingDrafts.length > 0) {
      setSignOutWarnOpen(true);
      return;
    }
    await signOutUser();
    navigate("/", { replace: true });
  }

  async function handleDeleteAccountSubmit(event: FormEvent) {
    event.preventDefault();
    setDeleteError(null);
    const parsed = deleteAccountInputSchema.safeParse({
      confirmationText: deleteConfirmText,
    });
    if (!parsed.success) {
      setDeleteError(parsed.error.issues[0]?.message ?? 'Type "DELETE" to confirm.');
      return;
    }
    setDeleteBusy(true);
    try {
      if (deletePassword.trim()) {
        await reauthenticateForDeletion(deletePassword);
      }
      await deleteAccount(parsed.data);
      await clearCurrentUserOfflineData().catch(() => undefined);
      navigate("/", { replace: true });
    } catch (err) {
      const msg = formatFirebaseError(err);
      if (
        msg.toLowerCase().includes("sign in again") &&
        !deletePassword.trim() &&
        firebaseUser?.providerData.some((p) => p.providerId === "google.com")
      ) {
        try {
          await reauthenticateForDeletion();
          await deleteAccount(parsed.data);
          await clearCurrentUserOfflineData().catch(() => undefined);
          navigate("/", { replace: true });
          return;
        } catch (reauthErr) {
          setDeleteError(formatFirebaseError(reauthErr));
          return;
        }
      }
      setDeleteError(msg);
    } finally {
      setDeleteBusy(false);
    }
  }

  return {
    section,
    navigate,
    account,
    firebaseUser,
    signOutUser,
    pendingDrafts,
    clearCurrentUserOfflineData,
    canInstall,
    isInstalled,
    promptInstall,
    showInstallSteps,
    setShowInstallSteps,
    accent,
    appearance,
    resolvedDark,
    ...connectionState,
    displayName,
    setDisplayName,
    username,
    setUsername,
    defaultCurrency,
    setDefaultCurrency,
    profileStatus,
    profileError,
    savingProfile,
    appearanceStatus,
    ...push,
    signOutWarnOpen,
    setSignOutWarnOpen,
    deleteOpen,
    setDeleteOpen,
    deleteConfirmText,
    setDeleteConfirmText,
    deletePassword,
    setDeletePassword,
    deleteBusy,
    deleteError,
    setDeleteError,
    exportBusy,
    exportStatus,
    exportError,
    handleExportAccount,
    handleProfileSubmit,
    handleAccentChange,
    handleAppearanceChange,
    handleSignOut,
    handleDeleteAccountSubmit,
  };
}
export type SettingsPageModel = ReturnType<typeof useSettingsPageModel>;
