import * as fields from "../../common/mcpFields";
import { z } from "zod";
import { executeCreateGuest, executeRespondFriendRequest, executeSendFriendRequest } from "../../api/friends";
import { isGroupAllowed, loadStandaloneContacts } from "../../common/mcpHelpers";
import { registerProfileTools } from "./registerProfileTools";
import { errResult, type McpToolContext } from "../../common/mcpTools";

export function registerProfileAndFriendTools(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin;
  void mcpSource;
  void onRateLimit;

  // --- Profile tools ---
  registerProfileTools(ctx);

  server.registerTool(
    "list_friends",
    {
      title: "List friends and guests",
      description:
        "Find accepted friends, pending requests and guests created by the user. Use friend UIDs or unclaimed guest IDs for standalone expenses and pairId for requests.",
      inputSchema: z.object({}),
      annotations: fields.read,
    },
    async () => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      if (grant.groupAccessMode === "selected") {
        return errResult("Group-restricted connections cannot access account-wide friends or guests.");
      }
      const { friendships, guests } = await loadStandaloneContacts(grant.uid);
      const accepted = friendships.filter((f) => f.status === "accepted");
      const pending = friendships.filter((f) => f.status === "pending");
      const lines: string[] = [];
      if (accepted.length > 0) {
        lines.push(
          `Friends: ${accepted
            .map((f) => {
              const other = f.senderUid === grant.uid ? f.recipientProfile : f.senderProfile;
              return `${other.displayName} (@${other.username}, uid=${other.uid})`;
            })
            .join(", ")}`,
        );
      }
      if (pending.length > 0) {
        lines.push(
          `Pending requests: ${pending
            .map((f) => {
              const incoming = f.recipientUid === grant.uid;
              const other = incoming ? f.senderProfile : f.recipientProfile;
              const direction = incoming ? "incoming" : "outgoing";
              return `${other.displayName} (@${other.username}, ${direction}, pairId: ${f.pairId})`;
            })
            .join(", ")}`,
        );
      }
      if (guests.length > 0) {
        lines.push(`Guests: ${guests.map((g) => `${g.displayName} (${g.guestId})`).join(", ")}`);
      }
      return {
        content: [
          {
            type: "text",
            text: lines.join("\n") || "No friends or guests yet.",
          },
        ],
        structuredContent: {
          friends: accepted,
          pendingRequests: pending,
          guests,
        },
      };
    },
  );

  server.registerTool(
    "add_friend",
    {
      title: "Send friend request",
      description:
        "Send a friend request using query (@username or exact email) or targetUid. A new friendship requires the recipient to accept.",
      inputSchema: z.object({
        query: z.string().trim().min(1).max(160).optional().describe("Exact email or @username of the intended recipient."),
        targetUid: z.string().trim().min(1).optional().describe("Known account UID instead of query."),
      }),
      annotations: fields.append,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      if (grant.groupAccessMode === "selected") {
        return errResult("Group-restricted connections cannot manage account-wide friendships.");
      }
      try {
        const friendship = await executeSendFriendRequest({
          actorUid: grant.uid,
          rawInput: args,
        });
        return {
          content: [
            {
              type: "text",
              text:
                friendship.status === "accepted"
                  ? `Already friends with ${friendship.recipientProfile.displayName}.`
                  : `Friend request sent to ${friendship.recipientProfile.displayName} (@${friendship.recipientProfile.username}).`,
            },
          ],
          structuredContent: { friendship },
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not send friend request.");
      }
    },
  );

  server.registerTool(
    "respond_to_friend_request",
    {
      title: "Accept or decline a friend request",
      description:
        "Accept or decline an incoming pending request using its pairId from list_friends. Check the signed-in user is the recipient.",
      inputSchema: z.object({
        pairId: z.string().trim().min(1).describe("ID of an incoming request from list_friends."),
        decision: z.enum(["accept", "decline"]).describe("The recipient's choice for this request."),
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      if (grant.groupAccessMode === "selected") {
        return errResult("Group-restricted connections cannot manage account-wide friendships.");
      }
      try {
        const friendship = await executeRespondFriendRequest({
          actorUid: grant.uid,
          rawInput: args,
        });
        return {
          content: [
            {
              type: "text",
              text: `Friend request ${friendship.status}.`,
            },
          ],
          structuredContent: { friendship },
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not respond to friend request.");
      }
    },
  );

  server.registerTool(
    "create_guest",
    {
      title: "Create a guest participant",
      description:
        "Create a guest without an account and return guestId. Supplying groupId also adds them to that group. Ask before creating anyone to resolve a missing name.",
      inputSchema: z.object({
        displayName: z.string().trim().min(1).max(60).describe("Name of the new guest."),
        groupId: z.string().trim().min(1).optional().describe("Optional group to join immediately. Required for group-restricted access."),
      }),
      annotations: fields.append,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      if (args.groupId && !isGroupAllowed(grant, args.groupId)) {
        return errResult("This connection is not authorized to access that group.");
      }
      if (!args.groupId && grant.groupAccessMode === "selected") {
        return errResult("Group-restricted connections can only create guests inside authorized groups.");
      }
      try {
        const guest = await executeCreateGuest({
          actorUid: grant.uid,
          rawInput: args,
        });
        return {
          content: [
            {
              type: "text",
              text: `Created guest ${guest.displayName} (${guest.guestId}).`,
            },
          ],
          structuredContent: { guest },
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not create guest.");
      }
    },
  );
}
