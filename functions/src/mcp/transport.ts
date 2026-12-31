import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { RateLimitError, ExpenseSource } from "../ledger/operations";
import type {
  ExpressRequest,
  ExpressResponse,
  VerifiedMcpGrant,
} from "../common/oauthHelpers";
import type { McpToolContext } from "../common/mcpTools";
import { errorInfo, logger } from "../common/logger";
import { serverInstructions } from "./instructions";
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

function instrumentMcpServerTools(server: McpServer): void {
  const originalRegisterTool = server.registerTool.bind(server);
  server.registerTool = ((name: string, config: unknown, cb: unknown) => {
    const handler = cb as (...args: unknown[]) => Promise<unknown>;
    const wrapped = async (...args: unknown[]) => {
      const startMs = Date.now();
      logger.info("mcp.tool.start", { tool: name });
      try {
        const result = await handler(...args);
        const durationMs = Date.now() - startMs;
        const resultObj =
          typeof result === "object" && result !== null
            ? (result as { isError?: boolean; content?: Array<{ text?: string }> })
            : undefined;
        if (resultObj?.isError) {
          logger.warn("mcp.tool.error_result", {
            tool: name,
            durationMs,
          });
        } else {
          logger.info("mcp.tool.done", {
            tool: name,
            durationMs,
          });
        }
        return result;
      } catch (err) {
        logger.error("mcp.tool.exception", {
          tool: name,
          durationMs: Date.now() - startMs,
          error: errorInfo(err),
        });
        throw err;
      }
    };
    return (originalRegisterTool as (...a: unknown[]) => unknown)(
      name,
      config,
      wrapped,
    );
  }) as typeof server.registerTool;
}

function createBillMatesMcpServer(
  grant: VerifiedMcpGrant,
  origin: string,
  onRateLimit: (err: RateLimitError) => void,
): McpServer {
  const server = new McpServer(
    { name: "billmates", title: "BillMates", version: "0.5.0" },
    { instructions: serverInstructions },
  );
  instrumentMcpServerTools(server);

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

export async function handleMcpPost(
  req: ExpressRequest,
  res: ExpressResponse,
  grant: VerifiedMcpGrant,
  origin: string,
  rpcMethod: string | null,
) {
  let capturedRateLimit: RateLimitError | null = null;
  const server = createBillMatesMcpServer(grant, origin, (err) => {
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
      logger.warn("mcp.rate_limited", {
        uid: grant.uid,
        grantId: grant.grantId,
        retryAfterSeconds: rateLimitErr.retryAfterSeconds,
        rpcMethod,
      });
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
}
