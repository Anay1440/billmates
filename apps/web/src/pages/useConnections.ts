import { listMcpConnectionsResultSchema, type McpConnectionSummary } from "@billmates/schemas";
import { useEffect, useRef, useState } from "react";
import { callBackend, useAuth } from "../context/AuthContext";

export function useConnections(uid: string, enabled: boolean) {
  const { revokeMcpConnection } = useAuth();
  const [loadingConnections, setLoading] = useState(true);
  const [connectionError, setError] = useState<string | null>(null);
  const [connections, setConnections] = useState<McpConnectionSummary[]>([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string>();
  const generation = useRef(0);

  async function load(after?: string) {
    const request = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      const response = await callBackend("listMcpConnections", { afterGrantId: after });
      if (request !== generation.current) return;
      const { connections: list, nextGrantId } = listMcpConnectionsResultSchema.parse(response);
      const activeList = list.filter((row) => row.status === "active");
      setConnections((previous) => after ? [...previous, ...activeList] : activeList);
      setCursor(nextGrantId ?? undefined);
    } catch {
      if (request === generation.current) setError("Unable to load connected apps. Try refreshing.");
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }

  useEffect(() => {
    setConnections([]);
    setCursor(undefined);
    if (enabled) void load();
    return () => { generation.current++; };
  }, [uid, enabled]);

  async function handleRevokeConnection(grantId: string) {
    const request = generation.current;
    setRevokingId(grantId);
    setError(null);
    try {
      await revokeMcpConnection({ grantId });
      if (request === generation.current) {
        setConnections((rows) => rows.filter((row) => row.grantId !== grantId));
      }
    } catch {
      if (request === generation.current) setError("Could not revoke access. Try again.");
    } finally {
      setRevokingId(null);
    }
  }

  return {
    connections, revokingId, handleRevokeConnection, loadingConnections, connectionError,
    hasMoreConnections: !!cursor,
    loadMoreConnections: () => void load(cursor),
    refreshConnections: () => void load(),
  };
}
