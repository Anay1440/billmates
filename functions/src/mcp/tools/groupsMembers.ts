import * as fields from "../../common/mcpFields";
import { z } from "zod";
import {
  executeArchiveGroup,
  executeLeaveGroup,
  executeRemoveGroupMember,
  executeUnarchiveGroup,
} from "../../api/groups";
import {
  loadAuthorizedGroup,
  requestDestructiveApprovalResponse,
  resolvePersonReference,
} from "../../common/mcpHelpers";

import {
  assistantGroup,
  errResult,
  type McpToolContext,
} from "../../common/mcpTools";

export function registerGroupMemberTools(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin; void mcpSource; void onRateLimit;

  server.registerTool(
    "remove_member",
    {
      title: "Remove member from group",
      description:
        "Remove an active member by personId or unique memberName after BillMates approval. Existing balances remain. Use leave_group for yourself.",
      inputSchema: z.object({
        ...fields.groupTarget,
        personId: z.string().optional().describe("Active member ID from get_group."),
        memberName: z.string().optional().describe("Unique active member name or @username instead of personId."),
        approvalId: fields.approvalId,
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const resolved = await loadAuthorizedGroup(grant, {
        groupId: args.groupId,
        groupName: args.groupName,
      });
      if (!resolved.ok) return errResult(resolved.message);
      if (!resolved.isActiveMember) {
        return errResult("Only active group members can remove members.");
      }
      if (resolved.group.archived) {
        return errResult("This group is archived and read-only.");
      }

      const targetRef = args.personId ?? args.memberName;
      if (!targetRef) return errResult("Provide personId or memberName.");
      const memberMatch = resolvePersonReference(
        targetRef,
        grant.uid,
        resolved.activeMembers,
      );
      if (!memberMatch.ok) return errResult(memberMatch.message);

      if (!args.approvalId) {
        return requestDestructiveApprovalResponse({
          origin,
          grant,
          action: "remove_member",
          targetId: memberMatch.person.personId,
          expectedVersion: null,
          params: {
            groupId: resolved.group.groupId,
            personId: memberMatch.person.personId,
          },
          title: `Remove ${memberMatch.person.displayName} from ${resolved.group.name}`,
          consequences:
            "Their existing balances are preserved, and they will lose access to future group expenses and edits.",
        });
      }

      try {
        const out = await executeRemoveGroupMember({
          actorUid: grant.uid,
          rawInput: {
            groupId: resolved.group.groupId,
            personId: memberMatch.person.personId,
          },
          source: mcpSource,
          approvalId: args.approvalId,
        });
        return {
          content: [
            {
              type: "text",
              text: `Removed ${out.member.displayName} from ${out.group.name}. Existing balances remain preserved.`,
            },
          ],
          structuredContent: { ...out, group: assistantGroup.parse(out.group) },
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not remove member.",
        );
      }
    },
  );

  server.registerTool(
    "leave_group",
    {
      title: "Leave group",
      description:
        "Leave the specified group after BillMates approval. Outstanding balances, history through departure and later repayments involving you remain visible.",
      inputSchema: z.object({
        ...fields.groupTarget,
        approvalId: fields.approvalId,
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const resolved = await loadAuthorizedGroup(grant, {
        groupId: args.groupId,
        groupName: args.groupName,
      });
      if (!resolved.ok) return errResult(resolved.message);
      if (!resolved.isActiveMember) {
        return errResult("You have already left this group.");
      }
      if (resolved.group.archived) {
        return errResult("This group is archived and read-only.");
      }

      if (!args.approvalId) {
        return requestDestructiveApprovalResponse({
          origin,
          grant,
          action: "leave_group",
          targetId: resolved.group.groupId,
          expectedVersion: null,
          params: { groupId: resolved.group.groupId },
          title: `Leave ${resolved.group.name}`,
          consequences:
            "Your outstanding balances stay preserved, and you will only see history up to departure plus repayments involving you.",
        });
      }

      try {
        const out = await executeLeaveGroup({
          actorUid: grant.uid,
          rawInput: { groupId: resolved.group.groupId },
          source: mcpSource,
          approvalId: args.approvalId,
        });
        return {
          content: [
            {
              type: "text",
              text: `Left ${out.group.name}. Your existing balances and pre-departure history remain accessible.`,
            },
          ],
          structuredContent: { ...out, group: assistantGroup.parse(out.group) },
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not leave group.",
        );
      }
    },
  );

  server.registerTool(
    "archive_group",
    {
      title: "Archive group",
      description:
        "Make a group read-only after BillMates approval. This freezes changes and pauses active schedules while preserving history and balances.",
      inputSchema: z.object({
        ...fields.groupTarget,
        approvalId: fields.approvalId,
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const resolved = await loadAuthorizedGroup(grant, {
        groupId: args.groupId,
        groupName: args.groupName,
      });
      if (!resolved.ok) return errResult(resolved.message);
      if (!resolved.isActiveMember) {
        return errResult("Only active group members can archive this group.");
      }
      if (resolved.group.archived) {
        return {
          content: [
            { type: "text", text: `${resolved.group.name} is already archived.` },
          ],
          structuredContent: { group: assistantGroup.parse(resolved.group) },
        };
      }

      if (!args.approvalId) {
        return requestDestructiveApprovalResponse({
          origin,
          grant,
          action: "archive_group",
          targetId: resolved.group.groupId,
          expectedVersion: null,
          params: { groupId: resolved.group.groupId },
          title: `Archive ${resolved.group.name}`,
          consequences:
            "All expenses, edits, repayments, membership changes and undos will be blocked until a member unarchives the group.",
        });
      }

      try {
        const group = await executeArchiveGroup({
          actorUid: grant.uid,
          rawInput: { groupId: resolved.group.groupId },
          source: mcpSource,
          approvalId: args.approvalId,
        });
        return {
          content: [{ type: "text", text: `Archived ${group.name}.` }],
          structuredContent: { group: assistantGroup.parse(group) },
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not archive group.",
        );
      }
    },
  );

  server.registerTool(
    "unarchive_group",
    {
      title: "Unarchive group",
      description:
        "Restore writes to an archived group. Schedules paused by archiving resume on future dates. Manually paused schedules stay paused.",
      inputSchema: z.object({
        ...fields.groupTarget,
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      const resolved = await loadAuthorizedGroup(grant, {
        groupId: args.groupId,
        groupName: args.groupName,
      });
      if (!resolved.ok) return errResult(resolved.message);
      try {
        const group = await executeUnarchiveGroup({
          actorUid: grant.uid,
          rawInput: { groupId: resolved.group.groupId },
        });
        return {
          content: [{ type: "text", text: `Unarchived ${group.name}.` }],
          structuredContent: { group: assistantGroup.parse(group) },
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not unarchive group.",
        );
      }
    },
  );
}
