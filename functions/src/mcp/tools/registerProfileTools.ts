import * as fields from "../../common/mcpFields";
import {
  appearanceModeSchema,
  currencyCodeSchema,
  themeAccentSchema,
  userAccountSchema,
} from "@billmates/schemas";
import { z } from "zod";
import { db } from "../../admin";
import { executeUpdateProfile } from "../../api/account";
import { errResult, type McpToolContext } from "../../common/mcpTools";

export function registerProfileTools(ctx: McpToolContext) {
  const { server, grant } = ctx;
  server.registerTool(
    "get_profile",
    {
      title: "Get current profile",
      description:
        "Identify the signed-in user by UID and username. Read their display name, default currency, custom categories and appearance settings.",
      inputSchema: z.object({}),
      annotations: fields.read,
    },
    async () => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      const userSnap = await db.collection("users").doc(grant.uid).get();
      if (!userSnap.exists) {
        return errResult("User profile not found.");
      }
      const account = userAccountSchema.parse(userSnap.data());
      return {
        content: [
          {
            type: "text",
            text: `${account.displayName} (@${account.username}) · Default currency ${account.defaultCurrency}`,
          },
        ],
        structuredContent: {
          uid: account.uid,
          displayName: account.displayName,
          username: account.username,
          defaultCurrency: account.defaultCurrency,
          themeAccent: account.themeAccent,
          appearanceMode: account.appearanceMode,
          customCategories: account.customCategories,
        },
      };
    },
  );

  server.registerTool(
    "set_profile",
    {
      title: "Update profile preferences",
      description:
        "Change only the requested account preferences (display name, default currency, theme accent or appearance mode). Requires account-wide write access.",
      inputSchema: z.object({
        displayName: z.string().trim().min(1).max(60).optional().describe("New display name. The unique username stays unchanged."),
        defaultCurrency: currencyCodeSchema.optional().describe("Default for new expenses when no group currency applies."),
        themeAccent: themeAccentSchema.optional().describe("Accent color for the app."),
        appearanceMode: appearanceModeSchema.optional().describe("Use the light, dark or device theme."),
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult(
          "This connection has read-only access (mcp:read) and cannot update profile preferences.",
        );
      }
      if (grant.groupAccessMode === "selected") {
        return errResult("Group-restricted connections cannot modify account-wide profile preferences.");
      }
      try {
        const updated = await executeUpdateProfile({
          actorUid: grant.uid,
          actorEmail: null,
          actorAvatarUrl: null,
          rawInput: {
            displayName: args.displayName,
            defaultCurrency: args.defaultCurrency,
            themeAccent: args.themeAccent,
            appearanceMode: args.appearanceMode,
          },
        });
        return {
          content: [
            {
              type: "text",
              text: `Updated profile: ${updated.displayName} · Default currency ${updated.defaultCurrency}.`,
            },
          ],
          structuredContent: {
            displayName: updated.displayName,
            username: updated.username,
            defaultCurrency: updated.defaultCurrency,
            themeAccent: updated.themeAccent,
            appearanceMode: updated.appearanceMode,
          },
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not update profile.");
      }
    },
  );

  // --- Friends & guest tools ---
}
