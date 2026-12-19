import { groupSummarySchema, type GroupSummary, type OAuthClientInfoResult } from "@billmates/schemas";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { Check, ShieldCheck } from "lucide-react";
import { ActionIcon } from "../common/ActionButton";
import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router";
import { Checkbox, Radio, RadioGroup } from "../common/Controls";
import { formatFirebaseError, useAuth } from "../context/AuthContext";
import { getServices } from "../firebase";

export function OAuthConsentPage() {
  const location = useLocation();
  const {
    authLoading,
    accountLoading,
    firebaseUser,
    emailVerified,
    account,
    getOAuthClientInfo,
    approveMcpConsent,
  } = useAuth();

  const params = new URLSearchParams(location.search);
  const clientId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";
  const codeChallenge = params.get("code_challenge") ?? "";
  const codeChallengeMethod = params.get("code_challenge_method") ?? "";
  const requestedScope = params.get("scope") ?? "mcp:read mcp:write";
  const state = params.get("state") ?? undefined;
  const resource = params.get("resource") ?? undefined;

  const [clientInfo, setClientInfo] = useState<OAuthClientInfoResult | null>(null);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [accessMode, setAccessMode] = useState<"read" | "read_write">(() =>
    requestedScope.includes("mcp:write") ? "read_write" : "read",
  );
  const [groupAccessMode, setGroupAccessMode] = useState<"all" | "selected">("all");
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [loadingClient, setLoadingClient] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account || !clientId || !redirectUri) {
      setLoadingClient(false);
      return;
    }
    let active = true;
    setLoadingClient(true);
    setError(null);
    getOAuthClientInfo({ clientId, redirectUri })
      .then((info) => {
        if (active) setClientInfo(info);
      })
      .catch((err) => {
        if (active) setError(formatFirebaseError(err));
      })
      .finally(() => {
        if (active) setLoadingClient(false);
      });
    return () => {
      active = false;
    };
  }, [account, clientId, redirectUri, getOAuthClientInfo]);

  useEffect(() => {
    if (!account) return;
    const { db } = getServices();
    const groupsQuery = query(
      collection(db, "groups"),
      where("memberUids", "array-contains", account.uid),
      orderBy("updatedAt", "desc"),
      limit(50),
    );
    return onSnapshot(groupsQuery, (snap) => {
      const next: GroupSummary[] = [];
      for (const docSnap of snap.docs) {
        const parsed = groupSummarySchema.safeParse({
          ...docSnap.data(),
          groupId: docSnap.id,
        });
        if (parsed.success) next.push(parsed.data);
      }
      setGroups(next);
    });
  }, [account]);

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

  const invalidRequest = !clientId || !redirectUri || !codeChallenge || codeChallengeMethod !== "S256";

  function toggleGroup(groupId: string) {
    setSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
    );
  }

  async function handleApprove(event: FormEvent) {
    event.preventDefault();
    if (invalidRequest || !clientInfo) return;
    setError(null);
    setSubmitting(true);
    try {
      const { redirectTo } = await approveMcpConsent({
        clientId,
        redirectUri,
        codeChallenge,
        codeChallengeMethod: "S256",
        accessMode,
        groupAccessMode,
        allowedGroupIds: groupAccessMode === "selected" ? selectedGroupIds : [],
        ...(state ? { state } : {}),
        ...(resource ? { resource } : {}),
      });
      window.location.assign(redirectTo);
    } catch (err) {
      setError(formatFirebaseError(err));
      setSubmitting(false);
    }
  }

  function handleDeny() {
    if (!redirectUri) return;
    const url = new URL(redirectUri);
    url.searchParams.set("error", "access_denied");
    if (state) url.searchParams.set("state", state);
    window.location.assign(url.toString());
  }

  return (
    <div className="min-h-screen bg-[var(--bm-bg)] text-[var(--bm-text)] flex items-center justify-center p-4">
      <main className="w-full max-w-lg rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="BillMates logo" width="40" height="40" className="rounded-xl" />
          <div>
            <h1 className="text-xl font-bold tracking-tight">Authorize assistant access</h1>
            <p className="text-xs text-[var(--bm-text-muted)]">
              Signed in as {account.displayName} (@{account.username})
            </p>
          </div>
        </div>

        {invalidRequest ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] p-4 text-sm text-[var(--bm-negative)]"
          >
            Invalid authorization request. Return to your assistant and start the connection again.
          </div>
        ) : loadingClient ? (
          <p className="text-sm text-[var(--bm-text-muted)]">Verifying requesting application…</p>
        ) : error && !clientInfo ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] p-4 text-sm text-[var(--bm-negative)]"
          >
            {error}
          </div>
        ) : clientInfo ? (
          <form onSubmit={handleApprove} className="space-y-5">
            <div className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck size={18} className="text-[var(--bm-accent)]" aria-hidden="true" />
                <span>{clientInfo.clientName} wants to connect to BillMates</span>
              </div>
              <p className="mt-1 text-xs text-[var(--bm-text-muted)]">
                This connection stays active until you revoke it in Settings → Connected apps.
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

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">Permissions</legend>
              <RadioGroup
                className="space-y-2"
                aria-label="Permissions"
                value={accessMode}
                onValueChange={(v) => setAccessMode(v as typeof accessMode)}
              >
                {" "}
                <label className="flex items-start gap-3 rounded-xl border border-[var(--bm-border)] p-3 cursor-pointer">
                  <Radio value="read_write" />{" "}
                  <div>
                    <div className="text-sm font-semibold">Read & write</div>
                    <div className="text-xs text-[var(--bm-text-muted)]">
                      View groups, balances and expenses, and create shared expenses
                    </div>
                  </div>
                </label>
                <label className="flex items-start gap-3 rounded-xl border border-[var(--bm-border)] p-3 cursor-pointer">
                  <Radio value="read" />{" "}
                  <div>
                    <div className="text-sm font-semibold">Read-only</div>
                    <div className="text-xs text-[var(--bm-text-muted)]">
                      View groups, balances and expenses without making changes
                    </div>
                  </div>
                </label>
              </RadioGroup>
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">Group access</legend>
              <RadioGroup
                className="space-y-2"
                aria-label="Group access"
                value={groupAccessMode}
                onValueChange={(v) => setGroupAccessMode(v as typeof groupAccessMode)}
              >
                {" "}
                <label className="flex items-center gap-2.5 rounded-xl border border-[var(--bm-border)] p-3 text-sm font-medium cursor-pointer">
                  <Radio value="all" /> <span>All your groups</span>
                </label>
                <label className="flex items-center gap-2.5 rounded-xl border border-[var(--bm-border)] p-3 text-sm font-medium cursor-pointer">
                  <Radio value="selected" /> <span>Selected groups only</span>
                </label>
              </RadioGroup>{" "}
              {groupAccessMode === "selected" ? (
                <div className="space-y-1.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3">
                  {groups.length === 0 ? (
                    <p className="text-xs text-[var(--bm-text-muted)]">You have no groups yet.</p>
                  ) : (
                    groups.map((group) => {
                      const checked = selectedGroupIds.includes(group.groupId);
                      return (
                        <label
                          key={group.groupId}
                          className="flex items-center justify-between rounded-lg bg-[var(--bm-surface)] px-3 py-2 text-sm cursor-pointer"
                        >
                          <span className="font-medium">{group.name}</span>
                          <Checkbox checked={checked} onCheckedChange={() => toggleGroup(group.groupId)} />
                        </label>
                      );
                    })
                  )}
                </div>
              ) : null}
            </fieldset>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleDeny}
                className="rounded-xl border border-[var(--bm-border)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
              >
                Deny
              </button>
              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting || undefined}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
                style={{
                  backgroundColor: "var(--bm-accent)",
                  color: "var(--bm-on-accent)",
                }}
              >
                <ActionIcon icon={Check} loading={submitting} size={16} />
                <span>{submitting ? "Approving…" : "Approve access"}</span>
              </button>
            </div>
          </form>
        ) : null}
      </main>
    </div>
  );
}
