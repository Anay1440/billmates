import { type GroupMemberInput, type PublicProfile } from "@billmates/schemas";
import { type FormEvent } from "react";
import { isLocalBuild } from "../common/emulatorHost";
import { formatFirebaseError } from "../context/AuthContext";
import { PendingMember } from "./GroupsPageShared";
import type { useGroupSubscriptions } from "./useGroupSubscriptions";

export function useGroupActions(state: ReturnType<typeof useGroupSubscriptions>) {
  const {
    navigate,
    createGroup,
    updateGroup,
    addGroupMember,
    addGroupMembers,
    removeGroupMember,
    leaveGroup,
    deleteGroup,
    dismissFormerGroup,
    archiveGroup,
    unarchiveGroup,
    createInvitation,
    selectedGroup,
    isPersonalGroup,
    groupName,
    setGroupName,
    groupCurrency,
    simplifyDebts,
    pendingMembers,
    setPendingMembers,
    setFormError,
    setSubmitting,
    editName,
    editCurrency,
    editSimplifyDebts,
    setManageError,
    setManageBusy,
    setManageAction,
    inviteGuestTarget,
    inviteEmail,
    setCreatedInviteUrl,
    setInviteBusy,
    setInviteError,
    confirmState,
    setConfirmState,
    setConfirmBusy,
    setConfirmError,
  } = state;
  function closeCreateDialog() {
    navigate("/app/groups", { replace: true });
  }
  function addGuestMember(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    setPendingMembers((prev) => [
      ...prev,
      {
        key: `guest-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        label: trimmed,
        sublabel: "Guest / test member",
        payload: { kind: "guest", displayName: trimmed },
      },
    ]);
  }

  function addSampleMembers() {
    if (!isLocalBuild()) return;
    setPendingMembers((prev) => {
      const existingNames = new Set(prev.map((m) => m.label.toLowerCase()));
      const additions: PendingMember[] = [];
      for (const sample of ["Priya", "Dev"]) {
        if (!existingNames.has(sample.toLowerCase())) {
          additions.push({
            key: `guest-${sample.toLowerCase()}-${Date.now()}`,
            label: sample,
            sublabel: "Test member",
            payload: { kind: "guest", displayName: sample },
          });
        }
      }
      return [...prev, ...additions];
    });
  }

  function addFoundProfile(profile: PublicProfile) {
    setPendingMembers((prev) => {
      if (prev.some((m) => m.key === `user-${profile.uid}`)) return prev;
      return [
        ...prev,
        {
          key: `user-${profile.uid}`,
          label: profile.displayName,
          sublabel: `@${profile.username}`,
          payload: { kind: "user", uid: profile.uid },
        },
      ];
    });
  }

  async function handleCreateSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const created = await createGroup({
        name: groupName,
        defaultCurrency: groupCurrency,
        simplifyDebts,
        members: pendingMembers.map((m) => m.payload),
      });
      setGroupName("");
      setPendingMembers([]);

      navigate("/app/groups/" + created.group.groupId, { replace: true });
    } catch (err) {
      setFormError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveGroupSettings(event: FormEvent) {
    event.preventDefault();
    if (!selectedGroup || isPersonalGroup) return;
    setManageError(null);
    setManageBusy(true);
    setManageAction("save");
    try {
      await updateGroup({
        groupId: selectedGroup.groupId,
        name: editName.trim(),
        defaultCurrency: editCurrency,
        simplifyDebts: editSimplifyDebts,
      });

      navigate("/app/groups/" + selectedGroup.groupId, { replace: true });
    } catch (err) {
      setManageError(formatFirebaseError(err));
    } finally {
      setManageBusy(false);
      setManageAction(null);
    }
  }

  async function handleAddMemberPayload(member: GroupMemberInput) {
    if (!selectedGroup || isPersonalGroup) return;
    setManageError(null);
    setManageBusy(true);
    setManageAction(member.kind === "guest" ? "add-guest" : "add-user");
    try {
      await addGroupMember({
        groupId: selectedGroup.groupId,
        member,
      });
    } catch (err) {
      setManageError(formatFirebaseError(err));
    } finally {
      setManageBusy(false);
      setManageAction(null);
    }
  }

  async function handleAddMembers(
    members: readonly GroupMemberInput[],
  ): Promise<string | null> {
    if (!selectedGroup || isPersonalGroup || members.length === 0) return null;
    setManageError(null);
    setManageBusy(true);
    setManageAction("add-user");
    try {
      await addGroupMembers({
        groupId: selectedGroup.groupId,
        members: [...members],
      });
      return null;
    } catch (err) {
      return formatFirebaseError(err);
    } finally {
      setManageBusy(false);
      setManageAction(null);
    }
  }

  async function handleUnarchive() {
    if (!selectedGroup) return;
    setManageError(null);
    setManageBusy(true);
    setManageAction("unarchive");
    try {
      await unarchiveGroup({ groupId: selectedGroup.groupId });
    } catch (err) {
      setManageError(formatFirebaseError(err));
    } finally {
      setManageBusy(false);
      setManageAction(null);
    }
  }

  async function handleExecuteConfirm() {
    if (!selectedGroup || !confirmState) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      if (confirmState.kind === "delete") {
        await deleteGroup({ groupId: confirmState.groupId });
        navigate("/app/groups", { replace: true });
      } else if (confirmState.kind === "dismiss") {
        await dismissFormerGroup({ groupId: confirmState.groupId });
        navigate("/app/groups", { replace: true });
      } else if (confirmState.kind === "archive") {
        await archiveGroup({ groupId: selectedGroup.groupId });
      } else if (confirmState.kind === "leave") {
        await leaveGroup({ groupId: selectedGroup.groupId });
        navigate("/app/groups", { replace: true });
      } else {
        await removeGroupMember({
          groupId: selectedGroup.groupId,
          personId: confirmState.member.personId,
        });
      }
      setConfirmState(null);
    } catch (err) {
      setConfirmError(formatFirebaseError(err));
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleCreateGuestInvite(event: FormEvent) {
    event.preventDefault();
    if (!selectedGroup || !inviteGuestTarget) return;
    setInviteBusy(true);
    setInviteError(null);
    try {
      const res = await createInvitation({
        kind: "guest_claim",
        guestId: inviteGuestTarget.personId,
        invitedEmail: inviteEmail.trim(),
        groupId: selectedGroup.groupId,
      });
      setCreatedInviteUrl(`${window.location.origin}${res.invitePath}`);
    } catch (err) {
      setInviteError(formatFirebaseError(err));
    } finally {
      setInviteBusy(false);
    }
  }

  return {
    ...state,
    closeCreateDialog,
    addGuestMember,
    addSampleMembers,
    addFoundProfile,
    handleCreateSubmit,
    handleSaveGroupSettings,
    handleAddMemberPayload,
    handleAddMembers,
    handleUnarchive,
    handleExecuteConfirm,
    handleCreateGuestInvite,
  };
}
