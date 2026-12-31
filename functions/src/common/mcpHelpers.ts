import { formatMinorUnits } from "@billmates/core";
import {
  friendshipRecordSchema,
  groupMemberSchema,
  groupSummarySchema,
  guestRecordSchema,
  type FriendshipRecord,
  type GroupMember,
  type GroupSummary,
  type GuestRecord,
  type McpApprovalAction,
} from "@billmates/schemas";
import { db } from "../admin";
import { getActiveMemberUids } from "./members";
import { buildApprovalParamsDigest, createPendingMcpApproval } from "./approvals";
import type { VerifiedMcpGrant } from "./oauthHelpers";

export function isGroupAllowed(grant: VerifiedMcpGrant, groupId: string): boolean {
  if (grant.groupAccessMode === "all") return true;
  return grant.allowedGroupIds.includes(groupId);
}

export { getActiveMemberUids };

export async function fetchAuthorizedGroups(grant: VerifiedMcpGrant): Promise<GroupSummary[]> {
  const snap = await db
    .collection("groups")
    .where("memberUids", "array-contains", grant.uid)
    .orderBy("updatedAt", "desc")
    .limit(50)
    .get();

  const groups: GroupSummary[] = [];
  for (const docSnap of snap.docs) {
    const parsed = groupSummarySchema.safeParse({
      ...docSnap.data(),
      groupId: docSnap.id,
    });
    if (!parsed.success) continue;
    if (!isGroupAllowed(grant, parsed.data.groupId)) continue;
    groups.push(parsed.data);
  }
  return groups;
}

export async function loadAuthorizedGroup(
  grant: VerifiedMcpGrant,
  args: { groupId?: string; groupName?: string },
): Promise<
  | {
      ok: true;
      group: GroupSummary;
      allMembers: GroupMember[];
      activeMembers: GroupMember[];
      isActiveMember: boolean;
    }
  | { ok: false; message: string }
> {
  if (args.groupId) {
    if (!isGroupAllowed(grant, args.groupId)) {
      return {
        ok: false,
        message: "This connection is not authorized to access that group.",
      };
    }
    const groupSnap = await db.collection("groups").doc(args.groupId).get();
    if (!groupSnap.exists) {
      return { ok: false, message: "Group not found." };
    }
    const group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    if (!group.memberUids.includes(grant.uid)) {
      return {
        ok: false,
        message: "You are not a member of that group.",
      };
    }
    const membersSnap = await groupSnap.ref.collection("members").orderBy("joinedAt", "asc").get();
    const allMembers = membersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
    const activeMembers = allMembers.filter((m) => m.status === "active");
    const isActiveMember = getActiveMemberUids(group).includes(grant.uid);
    return { ok: true, group, allMembers, activeMembers, isActiveMember };
  }

  if (args.groupName) {
    const needle = args.groupName.trim().toLowerCase();
    const groups = await fetchAuthorizedGroups(grant);
    const exact = groups.filter((g) => g.name.toLowerCase() === needle);
    const matches = exact.length > 0 ? exact : groups.filter((g) => g.name.toLowerCase().includes(needle));
    if (matches.length === 0) {
      return {
        ok: false,
        message: `No authorized group matched "${args.groupName}".`,
      };
    }
    if (matches.length > 1) {
      const options = matches.map((m) => `${m.name} (${m.groupId})`).join(", ");
      return {
        ok: false,
        message: `Multiple groups match "${args.groupName}": ${options}. Specify which groupId to use.`,
      };
    }
    return loadAuthorizedGroup(grant, { groupId: matches[0]!.groupId });
  }

  return {
    ok: false,
    message: "Provide groupId or groupName.",
  };
}

export interface NamedEntity {
  readonly personId: string;
  readonly uid: string | null;
  readonly displayName: string;
  readonly username: string | null;
}

export function resolvePersonReference(
  ref: string,
  actorUid: string,
  people: readonly NamedEntity[],
): { ok: true; person: NamedEntity } | { ok: false; message: string } {
  const trimmed = ref.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "me" || lower === "i" || lower === "you" || lower === "self") {
    const self = people.find((m) => m.personId === actorUid || m.uid === actorUid);
    if (self) return { ok: true, person: self };
  }

  const byId = people.find((m) => m.personId === trimmed || m.uid === trimmed);
  if (byId) return { ok: true, person: byId };

  const cleanUsername = lower.replace(/^@+/, "");
  const byUsername = people.filter((m) => m.username && m.username.toLowerCase() === cleanUsername);
  if (byUsername.length === 1) {
    return { ok: true, person: byUsername[0]! };
  }

  const exactNames = people.filter((m) => m.displayName.trim().toLowerCase() === lower);
  if (exactNames.length === 1) {
    return { ok: true, person: exactNames[0]! };
  }
  if (exactNames.length > 1) {
    return {
      ok: false,
      message: `Multiple people match "${trimmed}". Specify a personId.`,
    };
  }

  const partialNames = people.filter((m) => m.displayName.trim().toLowerCase().includes(lower));
  if (partialNames.length === 1) {
    return { ok: true, person: partialNames[0]! };
  }
  if (partialNames.length > 1) {
    return {
      ok: false,
      message: `Multiple people match "${trimmed}". Specify which person.`,
    };
  }

  return {
    ok: false,
    message: `No match found for "${trimmed}". Ask before adding someone new.`,
  };
}

export async function loadStandaloneContacts(uid: string): Promise<{
  people: NamedEntity[];
  friendships: FriendshipRecord[];
  guests: GuestRecord[];
}> {
  const [userSnap, friendsSnap, guestsSnap] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db
      .collection("friendships")
      .where("pairUids", "array-contains", uid)
      .orderBy("updatedAt", "desc")
      .limit(100)
      .get(),
    db.collection("guests").where("createdBy", "==", uid).orderBy("createdAt", "desc").limit(100).get(),
  ]);

  const people: NamedEntity[] = [];
  if (userSnap.exists) {
    const u = userSnap.data() as Record<string, unknown>;
    people.push({
      personId: uid,
      uid,
      displayName: String(u.displayName ?? "You"),
      username: typeof u.username === "string" ? u.username : null,
    });
  }

  const friendships = friendsSnap.docs.map((d) => friendshipRecordSchema.parse(d.data()));
  for (const f of friendships) {
    if (f.status !== "accepted") continue;
    const other = f.senderUid === uid ? f.recipientProfile : f.senderProfile;
    people.push({
      personId: other.uid,
      uid: other.uid,
      displayName: other.displayName,
      username: other.username,
    });
  }

  const guests = guestsSnap.docs.map((d) => guestRecordSchema.parse(d.data()));
  for (const g of guests) {
    if (g.claimedByUid) continue;
    people.push({
      personId: g.guestId,
      uid: null,
      displayName: g.displayName,
      username: null,
    });
  }

  return { people, friendships, guests };
}

export async function requestDestructiveApprovalResponse(args: {
  origin: string;
  grant: VerifiedMcpGrant;
  action: McpApprovalAction;
  targetId: string;
  expectedVersion: number | null;
  params: unknown;
  title: string;
  consequences: string;
}) {
  const approval = await createPendingMcpApproval({
    uid: args.grant.uid,
    grantId: args.grant.grantId,
    clientName: args.grant.clientName || "MCP",
    action: args.action,
    targetId: args.targetId,
    expectedVersion: args.expectedVersion,
    paramsDigest: buildApprovalParamsDigest(args.params),
    title: args.title,
    consequences: args.consequences,
  });

  const approvalUrl = `${args.origin}/oauth/approve?approvalId=${encodeURIComponent(approval.approvalId)}`;
  return {
    content: [
      {
        type: "text" as const,
        text: `Confirmation required: ${args.title}. ${args.consequences}\nApprove in BillMates: ${approvalUrl}\nThen retry with approvalId="${approval.approvalId}".`,
      },
    ],
    structuredContent: {
      requiresApproval: true,
      approvalId: approval.approvalId,
      approvalUrl,
      action: args.action,
      targetId: args.targetId,
      expectedVersion: args.expectedVersion,
      title: args.title,
      consequences: args.consequences,
    },
  };
}

export function formatExpenseSummaryLine(e: {
  expenseId: string;
  version: number;
  description: string;
  groupName: string | null;
  scopeType: string;
  totalMinor: number;
  currency: string;
  status: string;
  createdByName: string;
  sourceLabel: string;
}): string {
  const scope = e.groupName ?? (e.scopeType === "personal" ? "Personal" : "Standalone");
  const statusTag = e.status === "deleted" ? " [deleted]" : "";
  return `${e.description}${statusTag} · ${scope} · ${formatMinorUnits(e.totalMinor, e.currency)} · Added by ${e.createdByName} via ${e.sourceLabel} (expenseId=${e.expenseId} version=${e.version})`;
}
