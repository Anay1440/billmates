import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import type { ExpressRequest, ExpressResponse } from "../../functions/src/common/oauthHelpers";
import { logger } from "../../functions/src/common/logger";
import { serveDiscovery } from "../../functions/src/mcp/discovery";
import { timeRequest } from "../../functions/src/mcp/timing";

const catalog = {
  initialize: { protocolVersion: "2025-11-25", serverInfo: { name: "billmates" } },
  list: { tools: [{ name: "list_groups" }] },
};
const list = { jsonrpc: "2.0", id: 0, method: "tools/list" };
function invoke(body: unknown, headers = {}) {
  const req = {
    body,
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json; charset=utf-8",
      ...headers,
    },
  } as ExpressRequest;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn(), end: vi.fn() };
  const handled = serveDiscovery(req, res as unknown as ExpressResponse, catalog);
  return { handled, ...res };
}

it("negotiates supported versions and falls back to the built SDK version", () => {
  for (const version of ["2025-03-26", "unknown"]) {
    const res = invoke({
      jsonrpc: "2.0", id: "abc", method: "initialize",
      params: { protocolVersion: version, capabilities: {}, clientInfo: { name: "test", version: "1" } },
    });
    expect(res.handled).toBe(true);
    expect(res.json).toHaveBeenCalledWith({
      jsonrpc: "2.0", id: "abc",
      result: { ...catalog.initialize, protocolVersion: version === "unknown" ? "2025-11-25" : version },
    });
  }
});

it("preserves request IDs and acknowledges initialized notifications without a body", () => {
  expect(invoke(list).json).toHaveBeenCalledWith({ jsonrpc: "2.0", id: 0, result: catalog.list });
  for (const accept of ["*/*", "application/json"]) {
    expect(invoke(list, { accept }).handled).toBe(true);
  }
  const notification = invoke({ jsonrpc: "2.0", method: "notifications/initialized" });
  expect(notification.status).toHaveBeenCalledWith(202);
  expect(notification.end).toHaveBeenCalledOnce();
  expect(notification.json).not.toHaveBeenCalled();
});

it("leaves invalid messages, unsupported headers, batches and tool execution to the SDK", () => {
  for (const res of [
    invoke([list]), invoke({ ...list, id: null }), invoke({ ...list, method: "initialize" }),
    invoke({ ...list, method: "tools/call" }), invoke({ ...list, params: { cursor: 42 } }),
    invoke(list, { accept: "text/plain" }), invoke(list, { "content-type": "text/plain" }),
    invoke(list, { "mcp-protocol-version": "invalid" }),
  ]) {
    expect(res.handled).toBe(false);
    expect(res.json).not.toHaveBeenCalled();
  }
});

it("records only one timing per response and never uses untrusted event names", () => {
  const log = vi.spyOn(logger, "info").mockImplementation(() => {});
  try {
    for (const success of [true, false]) {
      const req = { method: "POST", path: "/mcp", body: { method: success ? "tools/list" : "secret" } };
      const res = Object.assign(new EventEmitter(), { statusCode: 200, writableFinished: success });
      const timing = timeRequest(req as ExpressRequest, res as unknown as ExpressResponse);
      timing.prebuilt = success;
      if (success) timing.auth.tokenReadMs = 17;
      if (success) res.emit("finish");
      res.emit("close");
    }
    expect(log).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith("mcp.timing.list", expect.objectContaining({
      firstRequest: true, aborted: false, prebuilt: true, tokenReadMs: 17, durationMs: expect.any(Number),
    }));
    expect(log).toHaveBeenCalledWith("mcp.timing.other", expect.objectContaining({
      firstRequest: false, aborted: true,
    }));
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
    expect(log.mock.calls[1]?.[1]).not.toHaveProperty("tokenReadMs");
  } finally {
    log.mockRestore();
  }
});
