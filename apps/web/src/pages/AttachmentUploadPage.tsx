import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useParams, useSearchParams } from "react-router";
import { CheckCircle2, FileUp } from "lucide-react";
import { Spinner } from "../common/ActionButton";
import {
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
} from "@billmates/schemas";
import { useAuth } from "../context/AuthContext";

export function AttachmentUploadPage() {
  const { expenseId, attachmentId } = useParams<{
    expenseId: string;
    attachmentId: string;
  }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { authLoading, accountLoading, firebaseUser, emailVerified, account } =
    useAuth();

  const uploadToken = searchParams.get("token") ?? "";
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (authLoading || accountLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)] text-sm text-[var(--bm-text-muted)]">
        Checking sign-in…
      </div>
    );
  }

  const next = encodeURIComponent(location.pathname + location.search);
  if (!firebaseUser) return <Navigate to={`/auth?next=${next}`} replace />;
  if (!emailVerified) return <Navigate to={`/verify-email?next=${next}`} replace />;
  if (!account) return <Navigate to={`/onboarding?next=${next}`} replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!uploadToken) {
      setError("Upload link is missing its token.");
      return;
    }
    if (!file) {
      setError("Select an image or PDF receipt to upload.");
      return;
    }
    if (
      !(ALLOWED_ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(
        file.type,
      )
    ) {
      setError("Unsupported file type. Upload a JPEG, PNG, WebP, GIF or PDF.");
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError("File exceeds the 10 MB limit.");
      return;
    }

    setUploading(true);
    try {
      const idToken = await firebaseUser!.getIdToken();
      const body = await file.arrayBuffer();
      const response = await fetch(
        `/api/attachments/upload?token=${encodeURIComponent(uploadToken)}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
            "Content-Type": file.type,
          },
          body,
        },
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(data?.error || "Receipt upload failed.");
      }
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not upload receipt.",
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)] px-4 py-10 text-[var(--bm-text)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <FileUp size={22} className="text-[var(--bm-accent)]" />
          <h1 className="text-lg font-bold">Upload receipt</h1>
        </div>
        <p className="text-xs text-[var(--bm-text-muted)]">
          Expense <span className="font-mono">{expenseId}</span> · Attachment{" "}
          <span className="font-mono">{attachmentId}</span>
        </p>

        {done ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-xl border border-[var(--bm-positive)] bg-[var(--bm-surface-subtle)] p-3.5 text-sm text-[var(--bm-positive)]">
              <CheckCircle2 size={18} />
              <span>Receipt uploaded and verified.</span>
            </div>
            <Link
              to="/app/activity"
              className="inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              Return to BillMates
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-negative)]"
              >
                {error}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="mcp-receipt-file"
                className="block text-sm font-medium"
              >
                Select receipt (JPEG, PNG, WebP, GIF, or PDF up to 10 MB)
              </label>
              <input
                id="mcp-receipt-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="mt-2 block w-full text-xs text-[var(--bm-text-muted)] file:mr-3 file:rounded-xl file:border file:border-[var(--bm-border)] file:bg-[var(--bm-surface-subtle)] file:px-3 file:py-2 file:text-xs file:font-semibold"
              />
            </div>

            <button
              type="submit"
              disabled={uploading || !file}
              aria-busy={uploading || undefined}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              {uploading ? <Spinner size={15} /> : null}
              <span>{uploading ? "Uploading…" : "Upload receipt"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
