import * as fields from "../../common/mcpFields";
import { z } from "zod";
import {
  balanceRecordSchema,
  currencyCodeSchema,
  type BalanceRecord,
} from "@billmates/schemas";
import { db } from "../../admin";
import {
  executeAddGroupMember,
  executeCreateGroup,
  executeUpdateGroup,
} from "../../api/groups";
import {
  fetchAuthorizedGroups,
  loadAuthorizedGroup,
} from "../../common/mcpHelpers";

import {
  assistantGroup,
  errResult,
  type McpToolContext,
} from "../../common/mcpTools";

export function registerGroupManageTools(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin; void mcpSource; void onRateLimit;

  // --- Group management tools ---
  server.registerTool(
    "list_groups",
    {
      title: "List groups",
      description:
        "Find accessible groups among the 50 most recently updated memberships. Returns group IDs, default currencies, member counts and archive status.",
      inputSchema: z.object({}),
      annotations: fields.read,
    },
    async () => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      const groups = await fetchAuthorizedGroups(grant);
      const summary =
        groups.length === 0
          ? "No authorized groups found."
          : groups
              .map(
                (g) =>
                  `${g.name} (${g.groupId}) · ${g.memberCount} members · ${g.defaultCurrency}${g.archived ? " [archived]" : ""}`,
              )
              .join("\n");
      return {
        content: [{ type: "text", text: summary }],
        structuredContent: { groups: groups.map(group => assistantGroup.parse(group)) },
      };
    },
  );

  server.registerTool(
    "get_group",
    {
      title: "Get group details",
      description:
        "Look up one group by groupId or unique groupName. Use members for active participant IDs, allMembers for former members, and balances for current nets.",
      inputSchema: z.object({
        ...fields.groupTarget,
      }),
      annotations: fields.read,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      const resolved = await loadAuthorizedGroup(grant, args);
      if (!resolved.ok) {
        return errResult(resolved.message);
      }
      const { group, activeMembers, allMembers, isActiveMember } = resolved;
      const balancesSnap = isActiveMember
        ? await db
            .collection("balances")
            .where("groupId", "==", group.groupId)
            .get()
        : await db
            .collection("balances")
            .where("authorizedUids", "array-contains", grant.uid)
            .where("groupId", "==", group.groupId)
            .get();
      const balances: BalanceRecord[] = balancesSnap.docs.map((d) =>
        balanceRecordSchema.parse(d.data()),
      );

      return {
        content: [
          {
            type: "text",
            text: `${group.name} (${group.groupId}) · ${group.defaultCurrency}${group.archived ? " [archived]" : ""} · ${activeMembers.length} active members: ${activeMembers.map((m) => `${m.displayName} (personId=${m.personId})`).join(", ")}.`,
          },
        ],
        structuredContent: {
          group: assistantGroup.parse(group),
          members: activeMembers,
          allMembers,
          balances,
        },
      };
    },
  );

  server.registerTool(
    "create_group",
    {
      title: "Create a group",
      description:
        "Create a shared group including the signed-in user and up to 20 others in total. Use accepted friends' UIDs and names of new guests.",
      inputSchema: z.object({
        name: z.string().trim().min(1).max(80).describe("New group name."),
        defaultCurrency: currencyCodeSchema.optional().describe("Default currency for new group expenses."),
        simplifyDebts: z.boolean().default(true).describe("Show fewer suggested transfers while preserving the original splits."),
        guestNames: z.array(z.string().trim().min(1)).max(20).optional().describe("Names of new guests without accounts."),
        memberUids: z.array(z.string().trim().min(1)).max(20).optional().describe("Accepted friends' UIDs from list_friends. The creator is included automatically."),
      }),
      annotations: fields.append,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      if (grant.groupAccessMode === "selected") {
        return errResult(
          "Group-restricted connections cannot create new groups outside their allowed list.",
        );
      }
      try {
        const members = [
          ...(args.memberUids ?? []).map((uid) => ({
            kind: "user" as const,
            uid,
          })),
          ...(args.guestNames ?? []).map((displayName) => ({
            kind: "guest" as const,
            displayName,
          })),
        ];
        const created = await executeCreateGroup({
          actorUid: grant.uid,
          rawInput: {
            name: args.name,
            defaultCurrency: args.defaultCurrency,
            simplifyDebts: args.simplifyDebts,
            members,
          },
        });
        return {
          content: [
            {
              type: "text",
              text: `Created group ${created.group.name} (${created.group.groupId}) with ${created.members.length} members.`,
            },
          ],
          structuredContent: created,
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not create group.",
        );
      }
    },
  );

  server.registerTool(
    "update_group",
    {
      title: "Update group settings",
      description:
        "Change a group's name, default currency or debt simplification. Identify it by groupId or current groupName. Existing amounts keep their currencies.",
      inputSchema: z.object({
        ...fields.groupTarget,
        name: z.string().trim().min(1).max(80).optional().describe("New group name."),
        defaultCurrency: currencyCodeSchema.optional().describe("Default currency for new group expenses."),
        simplifyDebts: z.boolean().optional().describe("Show fewer suggested transfers while preserving the original splits."),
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
        const updated = await executeUpdateGroup({
          actorUid: grant.uid,
          rawInput: {
            groupId: resolved.group.groupId,
            name: args.name,
            defaultCurrency: args.defaultCurrency,
            simplifyDebts: args.simplifyDebts,
          },
        });
        return {
          content: [
            {
              type: "text",
              text: `Updated group ${updated.name} · ${updated.defaultCurrency} · Simplify debts ${updated.simplifyDebts ? "on" : "off"}.`,
            },
          ],
          structuredContent: { group: assistantGroup.parse(updated) },
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not update group.",
        );
      }
    },
  );

  server.registerTool(
    "invite_member",
    {
      title: "Add member to group",
      description:
        "Add one member directly to a group by groupId or groupName. Supply an accepted friend's userUid or a new guestDisplayName. Members can see group history.",
      inputSchema: z.object({
        ...fields.groupTarget,
        userUid: z.string().optional().describe("Accepted friend's UID from list_friends. Omit guestDisplayName."),
        guestDisplayName: z.string().optional().describe("Creates a new guest. Omit userUid."),
      }),
      annotations: fields.append,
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
      if (!args.userUid && !args.guestDisplayName) {
        return errResult("Provide userUid or guestDisplayName.");
      }
      try {
        const out = await executeAddGroupMember({
          actorUid: grant.uid,
          rawInput: {
            groupId: resolved.group.groupId,
            member: args.userUid
              ? { kind: "user", uid: args.userUid }
              : { kind: "guest", displayName: args.guestDisplayName! },
          },
        });
        return {
          content: [
            {
              type: "text",
              text: `Added ${out.member.displayName} to ${out.group.name}.`,
            },
          ],
          structuredContent: { ...out, group: assistantGroup.parse(out.group) },
        };
      } catch (err) {
        return errResult(
          err instanceof Error ? err.message : "Could not add member.",
        );
      }
    },
  );
}
