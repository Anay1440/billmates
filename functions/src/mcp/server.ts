import { onRequest } from "firebase-functions/v2/https";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  RateLimitError,
  type ExpenseSource,
} from "../ledger/operations";
import {
  resolvePublicOrigin,
  verifyMcpBearerToken,
  type VerifiedMcpGrant,
} from "./oauth";
import type { McpToolContext } from "../common/mcpTools";
import { registerProfileAndFriendTools } from "./tools/profileAndFriends";
import { registerGroupManageTools } from "./tools/groupsManage";
import { registerGroupMemberTools } from "./tools/groupsMembers";
import { registerBalanceTools } from "./tools/balances";
import { registerExpenseCreateTool } from "./tools/expenseCreate";
import { registerExpenseManageTools } from "./tools/expenseManage";
import { registerSettlementAndUndoTools } from "./tools/settlementsAndUndo";
import { registerCollaborationTools } from "./tools/collaboration";
import { registerReceiptUploadTool } from "./tools/receipts";
import { registerRecurringTools } from "./tools/recurring";

function createBillMatesMcpServer(
  grant: VerifiedMcpGrant,
  origin: string,
  onRateLimit: (err: RateLimitError) => void,
): McpServer {
  const server = new McpServer({
    name: "billmates",
    version: "0.5.0",
  });

  const mcpSource: ExpenseSource = {
    channel: "mcp",
    clientName: grant.clientName || "MCP",
    grantId: grant.grantId,
  };

  const ctx: McpToolContext = {
    server,
    grant,
    origin,
    mcpSource,
    onRateLimit,
  };

  registerProfileAndFriendTools(ctx);
  registerGroupManageTools(ctx);
  registerGroupMemberTools(ctx);
  registerBalanceTools(ctx);
  registerExpenseCreateTool(ctx);
  registerExpenseManageTools(ctx);
  registerSettlementAndUndoTools(ctx);
  registerReceiptUploadTool(ctx);
  registerCollaborationTools(ctx);
  registerRecurringTools(ctx);

  return server;
}

export const mcp = onRequest({ invoker: "public" }, async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version",
  );
  res.set("Access-Control-Expose-Headers", "WWW-Authenticate, Retry-After");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  const origin = resolvePublicOrigin(req);
  const authResult = await verifyMcpBearerToken(req, origin);
  if (!authResult.ok) {
    res
      .set("WWW-Authenticate", authResult.wwwAuthenticate)
      .set("Cache-Control", "no-store")
      .status(authResult.status)
      .json({
        error: "unauthorized",
        error_description: authResult.message,
      });
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use POST for stateless MCP requests.",
      },
      id: null,
    });
    return;
  }

  let capturedRateLimit: RateLimitError | null = null;
  const server = createBillMatesMcpServer(authResult.grant, origin, (err) => {
    capturedRateLimit = err;
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);

    const requestUrl = `${origin}${req.originalUrl || req.url || "/mcp"}`;
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        headers.set(key, value);
      } else if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      }
    }
    if (!headers.has("accept")) {
      headers.set("accept", "application/json, text/event-stream");
    }

    const bodyText =
      req.body !== undefined ? JSON.stringify(req.body) : undefined;
    const webRequest = new Request(requestUrl, {
      method: req.method,
      headers,
      body: bodyText,
    });

    const webResponse = await transport.handleRequest(webRequest, {
      parsedBody: req.body,
    });

    if (capturedRateLimit !== null) {
      const rateLimitErr: RateLimitError = capturedRateLimit;
      const rpcId =
        typeof req.body === "object" && req.body !== null && "id" in req.body
          ? ((req.body as { id?: unknown }).id ?? null)
          : null;
      res
        .status(429)
        .set("Retry-After", String(rateLimitErr.retryAfterSeconds))
        .set("Cache-Control", "no-store")
        .json({
          jsonrpc: "2.0",
          id: rpcId,
          error: {
            code: -32029,
            message: rateLimitErr.message,
            data: { retryAfterSeconds: rateLimitErr.retryAfterSeconds },
          },
        });
      return;
    }

    res.status(webResponse.status);
    webResponse.headers.forEach((value, key) => {
      if (key.toLowerCase() !== "transfer-encoding") {
        res.setHeader(key, value);
      }
    });
    const responseBuffer = Buffer.from(await webResponse.arrayBuffer());
    res.send(responseBuffer);
  } finally {
    await transport.close();
    await server.close();
  }
});
