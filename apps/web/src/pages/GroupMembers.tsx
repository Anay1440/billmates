import { Mail, UserMinus } from "lucide-react";
import { useMemo } from "react";
import { IconButton } from "../common/ActionButton";
import { MemberCombobox } from "../components/MemberCombobox";
import { useAuth } from "../context/AuthContext";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function GroupMembers({ model }: { model: GroupsPageModel }) {
  const { sendFriendRequest } = useAuth();
  const {
    account,
    friends,
    discoverProfile,
    selectedGroup,
    isActiveMember,
    members,
    membersLoading,
    settingsOpen,
    manageBusy,
    setInviteGuestTarget,
    setInviteEmail,
    setCreatedInviteUrl,
    setInviteError,
    setConfirmState,
    setConfirmError,
    handleAddMemberPayload,
    isMePerson,
  } = model;

  const existingUids = useMemo(() => {
    const uids = new Set<string>([account.uid]);
    for (const member of members) {
      if (member.status === "active" && member.uid) {
        uids.add(member.uid);
      }
    }
    return uids;
  }, [account.uid, members]);

  if (!selectedGroup) return null;
  return (
    <div className="space-y-4 border-t border-[var(--bm-border)] pt-5">
      <h2 className="text-lg font-bold">Members ({members.filter((m) => m.status === "active").length})</h2>
      {settingsOpen && !selectedGroup.archived ? (
        <div className="space-y-2">
          <label htmlFor="group-add-member" className="block text-xs font-semibold">
            Add member to {selectedGroup.name}
          </label>
          <MemberCombobox
            id="group-add-member"
            label={`Add member to ${selectedGroup.name}`}
            currentUid={account.uid}
            friends={friends}
            existingUids={existingUids}
            busy={manageBusy}
            requireFriendship
            discoverProfile={discoverProfile}
            onSendFriendRequest={async (profile) => {
              await sendFriendRequest({ targetUid: profile.uid });
            }}
            onSelectMember={(member) => handleAddMemberPayload(member)}
          />
        </div>
      ) : null}
      {membersLoading ? (
        <p className="mt-2 text-sm text-[var(--bm-text-muted)]">Loading members…</p>
      ) : (
        <ul className="divide-y divide-[var(--bm-border)] rounded-xl border border-[var(--bm-border)]">
          {members.map((member) => {
            const self = isMePerson(member.personId, member.uid);
            return (
              <li
                key={member.personId}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <div>
                  <span className="font-semibold">{member.displayName}</span>
                  {member.username ? (
                    <span className="ml-2 text-xs text-[var(--bm-text-muted)]">@{member.username}</span>
                  ) : null}
                  {member.status === "former" ? (
                    <span className="ml-2 rounded-full bg-[var(--bm-surface-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--bm-text-muted)]">
                      Former
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  {member.kind === "guest" &&
                  member.status === "active" &&
                  !selectedGroup.archived &&
                  isActiveMember ? (
                    <IconButton
                      label="Invite to claim"
                      icon={Mail}
                      size={14}
                      className="h-8 w-8 rounded-lg"
                      onClick={() => {
                        setInviteGuestTarget(member);
                        setInviteEmail("");
                        setCreatedInviteUrl(null);
                        setInviteError(null);
                      }}
                    />
                  ) : null}

                  {!self && member.status === "active" && !selectedGroup.archived && isActiveMember ? (
                    <IconButton
                      label={`Remove ${member.displayName}`}
                      icon={UserMinus}
                      size={14}
                      variant="danger"
                      className="h-8 w-8 rounded-lg"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "remove", member });
                      }}
                    />
                  ) : null}

                  {member.kind === "guest" ? (
                    <span className="rounded-full bg-[var(--bm-surface-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--bm-text-muted)]">
                      Guest
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
