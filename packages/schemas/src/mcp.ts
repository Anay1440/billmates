import { z } from "zod";

export const mcpApprovalActionSchema = z.enum([
  "delete_expense",
  "delete_attachment",
  "remove_member",
  "leave_group",
  "archive_group",
  "undo",
]);
export type McpApprovalAction = z.infer<typeof mcpApprovalActionSchema>;

export const mcpApprovalRecordSchema = z.object({
  approvalId: z.string().min(1),
  uid: z.string().min(1),
  grantId: z.string().min(1),
  clientName: z.string().min(1),
  action: mcpApprovalActionSchema,
  targetId: z.string().min(1),
  expectedVersion: z.number().int().nullable(),
  paramsDigest: z.string().min(1),
  title: z.string().min(1),
  consequences: z.string().min(1),
  status: z.enum(["pending", "approved", "consumed", "rejected"]),
  createdAt: z.string(),
  expiresAt: z.string(),
  approvedAt: z.string().nullable(),
  consumedAt: z.string().nullable(),
});
export type McpApprovalRecord = z.infer<typeof mcpApprovalRecordSchema>;

export const approveMcpActionInputSchema = z.object({
  approvalId: z.string().trim().min(1),
  decision: z.enum(["approve", "reject"]),
});
export type ApproveMcpActionInput = z.infer<typeof approveMcpActionInputSchema>;

export const mcpScopeSchema = z.enum(["mcp:read", "mcp:write"]);
export type McpScope = z.infer<typeof mcpScopeSchema>;

export const mcpConnectionSummarySchema = z.object({
  grantId: z.string().min(1),
  uid: z.string().min(1),
  clientId: z.string().min(1),
  clientName: z.string().min(1),
  scopes: z.array(mcpScopeSchema).min(1),
  groupAccessMode: z.enum(["all", "selected"]),
  allowedGroupIds: z.array(z.string()),
  allowedGroupNames: z.array(z.string()),
  status: z.enum(["active", "revoked"]),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
});
export type McpConnectionSummary = z.infer<typeof mcpConnectionSummarySchema>;

export const getOAuthClientInfoInputSchema = z.object({
  clientId: z.string().trim().min(1),
  redirectUri: z.string().url(),
});
export type GetOAuthClientInfoInput = z.infer<
  typeof getOAuthClientInfoInputSchema
>;

export const oauthClientInfoResultSchema = z.object({
  clientId: z.string().min(1),
  clientName: z.string().min(1),
  redirectUri: z.string().url(),
});
export type OAuthClientInfoResult = z.infer<typeof oauthClientInfoResultSchema>;

export const approveMcpConsentInputSchema = z.object({
  clientId: z.string().trim().min(1),
  redirectUri: z.string().url(),
  codeChallenge: z.string().trim().min(43).max(128),
  codeChallengeMethod: z.literal("S256"),
  accessMode: z.enum(["read", "read_write"]),
  groupAccessMode: z.enum(["all", "selected"]),
  allowedGroupIds: z.array(z.string().trim().min(1)).default([]),
  state: z.string().nullish(),
  resource: z.string().nullish(),
});
export type ApproveMcpConsentInput = z.infer<
  typeof approveMcpConsentInputSchema
>;

export const approveMcpConsentResultSchema = z.object({
  redirectTo: z.string().url(),
});
export type ApproveMcpConsentResult = z.infer<
  typeof approveMcpConsentResultSchema
>;

export const revokeMcpConnectionInputSchema = z.object({
  grantId: z.string().trim().min(1),
});
export type RevokeMcpConnectionInput = z.infer<
  typeof revokeMcpConnectionInputSchema
>;

export const listMcpConnectionsInputSchema = z.object({
  afterGrantId: z.string().regex(/^grant_[a-f0-9]{24}$/).optional(),
}).strict();

export const listMcpConnectionsResultSchema = z.object({
  connections: z.array(mcpConnectionSummarySchema).max(25),
  nextGrantId: z.string().nullable(),
});
