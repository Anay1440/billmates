import { useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { AlertTriangle, Check, X } from "lucide-react";
import { ActionIcon } from "../common/ActionButton";
import { doc, onSnapshot } from "firebase/firestore";
import {
  mcpApprovalRecordSchema,
  type McpApprovalRecord,
} from "@billmates/schemas";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { getServices } from "../firebase";

export function OAuthApprovePage() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const approvalId = params.get("approvalId") ?? "";

  const {
    authLoading,
    accountLoading,
    firebaseUser,
    emailVerified,
    account,
    approveMcpAction,
  } = useAuth();

  const [record, setRecord] = useState<McpApprovalRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyDecision, setBusyDecision] = useState<"approve" | "reject" | null>(null);
  const busy = busyDecision !== null;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account || !approvalId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { db } = getServices();
    return onSnapshot(
      doc(db, "mcpApprovals", approvalId),
      (snap) => {
        if (!snap.exists()) {
          setRecord(null);
          setError("Approval request not found.");
        } else {
          const parsed = mcpApprovalRecordSchema.safeParse(snap.data());
          if (parsed.success) {
            setRecord(parsed.data);
          } else {
            setError("Invalid approval record.");
          }
        }
        setLoading(false);
      },
      (err) => {
        setError(formatFirebaseError(err));
        setLoading(false);
      },
    );
  }, [account, approvalId]);

  if (authLoading || accountLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)] text-sm text-[var(--bm-text-muted)]">
        Checking your BillMates session…
      </div>
    );
  }

  const nextParam = encodeURIComponent(location.pathname + location.search);
  if (!firebaseUser) {
    return <Navigate to={`/auth?next=${nextParam}`} replace />;
  }
  if (!emailVerified) {
    return <Navigate to={`/verify-email?next=${nextParam}`} replace />;
  }
  if (!account) {
    return <Navigate to={`/onboarding?next=${nextParam}`} replace />;
  }

  async function handleDecision(decision: "approve" | "reject") {
    if (!approvalId) return;
    setBusyDecision(decision);
    setError(null);
    try {
      const updated = await approveMcpAction({ approvalId, decision });
      setRecord(updated);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusyDecision(null);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bm-bg)] text-[var(--bm-text)] flex items-center justify-center p-4">
      <main className="w-full max-w-lg rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bm-surface-subtle)] text-[var(--bm-negative)]">
            <AlertTriangle size={20} aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              Confirm assistant action
            </h1>
            <p className="text-xs text-[var(--bm-text-muted)]">
              Signed in as {account.displayName} (@{account.username})
            </p>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--bm-text-muted)]">
            Loading approval details…
          </p>
        ) : error && !record ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] p-4 text-sm text-[var(--bm-negative)]"
          >
            {error}
          </div>
        ) : record ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--bm-text-muted)]">
                Requested by {record.clientName}
              </div>
              <div className="text-base font-bold">{record.title}</div>
              <p className="text-xs text-[var(--bm-text-muted)]">
                {record.consequences}
              </p>
              <div className="text-[11px] text-[var(--bm-text-muted)]">
                Approval ID: {record.approvalId} · Status: {record.status}
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
              >
                {error}
              </div>
            ) : null}

            {record.status === "pending" ? (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  aria-busy={busyDecision === "reject" || undefined}
                  onClick={() => void handleDecision("reject")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bm-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer disabled:opacity-50"
                >
                  <ActionIcon icon={X} loading={busyDecision === "reject"} size={16} />
                  <span>{busyDecision === "reject" ? "Rejecting…" : "Reject"}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-busy={busyDecision === "approve" || undefined}
                  onClick={() => void handleDecision("approve")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--bm-negative)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
                >
                  <ActionIcon icon={Check} loading={busyDecision === "approve"} size={16} />
                  <span>{busyDecision === "approve" ? "Confirming…" : "Confirm action"}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-4 py-3 text-xs">
                <span>
                  {record.status === "approved"
                    ? "Approved. Return to your assistant and retry the tool call with this approvalId."
                    : `This request is ${record.status}.`}
                </span>
                <Link
                  to="/app/home"
                  className="font-semibold text-[var(--bm-accent)] hover:underline"
                >
                  Back to BillMates
                </Link>
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
