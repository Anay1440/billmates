import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router";
import { Check, UserCheck, Users } from "lucide-react";
import { ActionIcon } from "../common/ActionButton";
import type { InvitationPreview } from "@billmates/schemas";
import { formatFirebaseError, useAuth } from "../context/AuthContext";

export function InvitePage() {
  const { inviteId = "" } = useParams<{ inviteId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    authLoading,
    accountLoading,
    firebaseUser,
    emailVerified,
    account,
    getInvitationPreview,
    claimInvitation,
  } = useAuth();

  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!account || !inviteId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    getInvitationPreview({ inviteId })
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch((err) => {
        if (active) setError(formatFirebaseError(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [account, inviteId, getInvitationPreview]);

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

  async function handleClaim() {
    if (!inviteId) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await claimInvitation({ inviteId });
      setDoneMessage(res.message);
      setTimeout(() => {
        navigate(res.kind === "guest_claim" ? "/app/groups" : "/app/friends", {
          replace: true,
        });
      }, 600);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bm-bg)] text-[var(--bm-text)] flex items-center justify-center p-4">
      <main className="w-full max-w-md rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <img
            src="/icon-192.png"
            alt="BillMates logo"
            width="40"
            height="40"
            className="rounded-xl"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              BillMates invitation
            </h1>
            <p className="text-xs text-[var(--bm-text-muted)]">
              Signed in as {account.displayName} ({account.email ?? `@${account.username}`})
            </p>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--bm-text-muted)]">
            Loading invitation…
          </p>
        ) : error && !preview ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] p-4 text-sm text-[var(--bm-negative)]"
          >
            {error}
          </div>
        ) : preview ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                {preview.kind === "guest_claim" ? (
                  <UserCheck
                    size={18}
                    className="text-[var(--bm-accent)]"
                    aria-hidden="true"
                  />
                ) : (
                  <Users
                    size={18}
                    className="text-[var(--bm-accent)]"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {preview.kind === "guest_claim"
                    ? `Claim guest history for ${preview.guestName ?? "guest"}`
                    : `${preview.createdByName} shared a friend invite`}
                </span>
              </div>
              <p className="text-xs text-[var(--bm-text-muted)]">
                {preview.kind === "guest_claim"
                  ? `Invited by ${preview.createdByName}${preview.groupName ? ` in ${preview.groupName}` : ""}. Your verified email must match the invited address.`
                  : "Accepting sends a friend request for them to confirm. Friend invitations never grant guest history."}
              </p>
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
              >
                {error}
              </div>
            ) : null}

            {doneMessage ? (
              <div
                role="status"
                className="rounded-xl border border-[var(--bm-positive)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-positive)]"
              >
                {doneMessage}
              </div>
            ) : (
              <div className="flex justify-end gap-2">
                <Link
                  to="/app/home"
                  className="rounded-xl border border-[var(--bm-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)]"
                >
                  Cancel
                </Link>
                <button
                  type="button"
                  disabled={submitting || preview.status === "revoked"}
                  aria-busy={submitting || undefined}
                  onClick={() => void handleClaim()}
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--bm-accent)",
                    color: "var(--bm-on-accent)",
                  }}
                >
                  <ActionIcon icon={Check} loading={submitting} size={16} />
                  <span>
                    {submitting
                      ? "Processing…"
                      : preview.kind === "guest_claim"
                        ? "Claim guest history"
                        : "Send friend request"}
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
