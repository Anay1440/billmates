import { z } from "zod";

export const healthResponse = z.object({
  service: z.literal("billmates"),
  ok: z.literal(true),
});
export type HealthResponse = z.infer<typeof healthResponse>;

export const previewAmount = z.number().int().min(1).max(99999999);

export const currencyCodeSchema = z.enum([
  "INR",
  "USD",
  "EUR",
  "GBP",
  "AUD",
  "CAD",
  "SGD",
  "AED",
  "JPY",
  "CHF",
  "NZD",
  "HKD",
]);
export type CurrencyCodeSchema = z.infer<typeof currencyCodeSchema>;

export const themeAccentSchema = z.enum(["Graphite", "Teal", "Indigo"]);
export type ThemeAccentSchema = z.infer<typeof themeAccentSchema>;

export const appearanceModeSchema = z.enum(["light", "dark", "system"]);
export type AppearanceModeSchema = z.infer<typeof appearanceModeSchema>;

const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "billmates",
  "deleted",
  "help",
  "me",
  "null",
  "root",
  "support",
  "system",
  "undefined",
  "you",
]);

export const usernameSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^@+/, "").toLowerCase())
  .pipe(
    z
      .string()
      .min(3, "Username must be at least 3 characters")
      .max(24, "Username must be 24 characters or fewer")
      .regex(
        /^[a-z0-9][a-z0-9_-]*[a-z0-9]$/,
        "Use lowercase letters, numbers, underscores or hyphens",
      )
      .refine(
        (value) => !RESERVED_USERNAMES.has(value),
        "That username is reserved",
      ),
  );

const RESERVED_DISPLAY_NAMES = new Set([
  "admin",
  "administrator",
  "all",
  "anonymous",
  "anyone",
  "billmates",
  "deleted",
  "everyone",
  "former",
  "friend",
  "guest",
  "help",
  "me",
  "member",
  "myself",
  "nobody",
  "none",
  "null",
  "other",
  "others",
  "owner",
  "removed",
  "root",
  "self",
  "someone",
  "support",
  "system",
  "undefined",
  "unknown",
  "user",
  "you",
  "yourself",
]);

export function isReservedDisplayName(value: string): boolean {
  const normalized = value.trim().replace(/\s+/g, " ").toLowerCase();
  return RESERVED_DISPLAY_NAMES.has(normalized);
}

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Display name is required")
  .max(60, "Display name must be 60 characters or fewer")
  .refine(
    (value) => !isReservedDisplayName(value),
    "That display name is reserved. Please use a different name.",
  );

export const completeOnboardingInputSchema = z.object({
  displayName: displayNameSchema,
  username: usernameSchema,
  defaultCurrency: currencyCodeSchema,
  themeAccent: themeAccentSchema.default("Graphite"),
  appearanceMode: appearanceModeSchema.default("system"),
});
export type CompleteOnboardingInput = z.infer<
  typeof completeOnboardingInputSchema
>;

export const updateProfileInputSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    username: usernameSchema.optional(),
    defaultCurrency: currencyCodeSchema.optional(),
    themeAccent: themeAccentSchema.optional(),
    appearanceMode: appearanceModeSchema.optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Provide at least one field to update",
  });
export type UpdateProfileInput = z.infer<typeof updateProfileInputSchema>;

export const discoverProfileInputSchema = z.object({
  query: z.string().trim().min(1, "Enter a username or email").max(160),
});
export type DiscoverProfileInput = z.infer<typeof discoverProfileInputSchema>;

export const publicProfileSchema = z.object({
  uid: z.string().min(1),
  displayName: z.string().min(1),
  username: z.string().min(1),
  avatarUrl: z.string().nullable(),
});
export type PublicProfile = z.infer<typeof publicProfileSchema>;

export const discoverProfileResultSchema = z.object({
  profile: publicProfileSchema.nullable(),
});
export type DiscoverProfileResult = z.infer<typeof discoverProfileResultSchema>;

export const accountStatusSchema = z.enum(["active", "closing"]);
export type AccountStatus = z.infer<typeof accountStatusSchema>;

export const userAccountSchema = z.object({
  uid: z.string().min(1),
  email: z.string().email().nullable(),
  displayName: z.string().min(1),
  username: z.string().min(1),
  defaultCurrency: currencyCodeSchema,
  themeAccent: themeAccentSchema,
  appearanceMode: appearanceModeSchema,
  avatarUrl: z.string().nullable(),
  personalGroupAvatarUrl: z.string().nullable().optional(),
  onboardingCompleted: z.literal(true),
  accountStatus: accountStatusSchema.default("active"),
  pushOptIn: z.boolean().default(false),
  guestClaimedAt: z.string().nullable().default(null),
  customCategories: z.array(z.string()).default([]),
  claimedGuestIds: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type UserAccount = z.infer<typeof userAccountSchema>;

export const groupMemberInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("user"),
    uid: z.string().trim().min(1),
  }),
  z.object({
    kind: z.literal("guest"),
    displayName: displayNameSchema,
  }),
]);
export type GroupMemberInput = z.infer<typeof groupMemberInputSchema>;

export const createGroupInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Group name is required")
    .max(80, "Group name must be 80 characters or fewer"),
  defaultCurrency: currencyCodeSchema.optional(),
  simplifyDebts: z.boolean().default(true),
  members: z.array(groupMemberInputSchema).max(20).default([]),
});
export type CreateGroupInput = z.infer<typeof createGroupInputSchema>;

export const groupMemberSchema = z.object({
  personId: z.string().min(1),
  kind: z.enum(["user", "guest"]),
  uid: z.string().nullable(),
  displayName: z.string().min(1),
  username: z.string().nullable(),
  status: z.enum(["active", "former"]),
  joinedAt: z.string(),
  leftAt: z.string().nullable(),
  addedBy: z.string().min(1),
});
export type GroupMember = z.infer<typeof groupMemberSchema>;

export const PICTURE_SIZE = 128;
export const setPictureInputSchema = z.strictObject({
  groupId: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,128}$/)
    .optional(),
  jpeg: z
    .string()
    .min(4)
    .max(65536)
    .regex(/^\/9j\/[A-Za-z0-9+/]*={0,2}$/)
    .nullable(),
  retryKey: z.uuid(),
});
export type SetPictureInput = z.infer<typeof setPictureInputSchema>;

export const groupSummarySchema = z.object({
  avatarStoragePath: z.string().nullable().optional(),
  dismissedMemberUids: z.array(z.string()).optional(),
  avatarUrl: z.string().nullable().optional(),
  groupId: z.string().min(1),
  name: z.string().min(1),
  defaultCurrency: currencyCodeSchema,
  simplifyDebts: z.boolean(),
  archived: z.boolean(),
  memberUids: z.array(z.string()),
  activeMemberUids: z.array(z.string()).optional(),
  memberCount: z.number().int().nonnegative(),
  createdBy: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GroupSummary = z.infer<typeof groupSummarySchema>;

export const createGroupResultSchema = z.object({
  group: groupSummarySchema,
  members: z.array(groupMemberSchema),
});
export type CreateGroupResult = z.infer<typeof createGroupResultSchema>;

export const updateGroupInputSchema = z
  .object({
    groupId: z.string().trim().min(1),
    name: z
      .string()
      .trim()
      .min(1, "Group name is required")
      .max(80, "Group name must be 80 characters or fewer")
      .optional(),
    defaultCurrency: currencyCodeSchema.optional(),
    simplifyDebts: z.boolean().optional(),
  })
  .refine(
    (d) =>
      d.name !== undefined ||
      d.defaultCurrency !== undefined ||
      d.simplifyDebts !== undefined,
    { message: "Provide at least one group field to update" },
  );
export type UpdateGroupInput = z.infer<typeof updateGroupInputSchema>;

export const addGroupMemberInputSchema = z.object({
  groupId: z.string().trim().min(1),
  member: groupMemberInputSchema,
});
export type AddGroupMemberInput = z.infer<typeof addGroupMemberInputSchema>;

export const addGroupMembersInputSchema = z.object({
  groupId: z.string().trim().min(1),
  members: z.array(groupMemberInputSchema).min(1, "Select at least one member to add").max(30),
});
export type AddGroupMembersInput = z.infer<typeof addGroupMembersInputSchema>;

export const removeGroupMemberInputSchema = z.object({
  groupId: z.string().trim().min(1),
  personId: z.string().trim().min(1),
});
export type RemoveGroupMemberInput = z.infer<
  typeof removeGroupMemberInputSchema
>;

export const deleteGroupInputSchema = z.strictObject({
  groupId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
});

export const groupActionInputSchema = z.object({
  groupId: z.string().trim().min(1),
});
export type GroupActionInput = z.infer<typeof groupActionInputSchema>;
