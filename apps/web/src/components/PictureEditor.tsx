import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { ActionIcon } from "../common/ActionButton";
import { createUuid } from "../common/retryKey";
import { isPersonalGroupId } from "@billmates/core";
import type { SetPictureInput } from "@billmates/schemas";
import { callBackend, formatFirebaseError } from "../context/AuthContext";
import { UserAvatar } from "../common/UserAvatar";
import { cropAndCompressPicture, PICTURE_ACCEPT } from "./pictureUtils";

type SavePhase = "idle" | "processing" | "uploading" | "removing";

const PHASE_LABELS: Record<Exclude<SavePhase, "idle">, string> = {
  processing: "Optimizing picture…",
  uploading: "Uploading picture…",
  removing: "Removing picture…",
};

export function PictureEditor({
  name,
  avatarUrl,
  groupId,
  className = "my-4",
}: {
  name: string;
  avatarUrl?: string | null;
  groupId?: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<SavePhase>("idle");
  const [progress, setProgress] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const busy = phase !== "idle";
  const label = groupId ? "Group picture" : "Profile picture";

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  async function save(file: File | null) {
    setMenuOpen(false);
    setError("");
    setStatus("");
    setPhase(file ? "processing" : "removing");
    setProgress(null);
    let ticker: number | undefined;
    try {
      const jpeg = file ? await cropAndCompressPicture(file) : null;
      if (file) {
        setPhase("uploading");
        setProgress(45);
        ticker = window.setInterval(() => {
          setProgress((current) =>
            current === null ? 45 : Math.min(90, current + 8),
          );
        }, 180);
      }
      await callBackend<SetPictureInput, unknown>("setPicture", {
        groupId,
        jpeg,
        retryKey: createUuid(),
      });
      setStatus(label + (file ? " saved." : " removed."));
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      if (ticker !== undefined) window.clearInterval(ticker);
      setPhase("idle");
      setProgress(null);
    }
  }

  const phaseLabel = phase === "idle" ? "" : PHASE_LABELS[phase];

  return (
    <div className={`${className} flex items-center gap-3`.trim()}>
      <div ref={menuRef} className="relative shrink-0">
        <input
          ref={input}
          hidden
          type="file"
          aria-label={label}
          accept={PICTURE_ACCEPT}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void save(file);
          }}
        />
        <button
          type="button"
          disabled={busy}
          aria-busy={busy || undefined}
          aria-label={avatarUrl ? `${label} options` : `Add ${label.toLowerCase()}`}
          aria-haspopup={avatarUrl ? "menu" : undefined}
          aria-expanded={avatarUrl ? menuOpen : undefined}
          onClick={() => {
            if (avatarUrl) setMenuOpen((prev) => !prev);
            else input.current?.click();
          }}
          className="group relative block rounded-full cursor-pointer disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
        >
          <UserAvatar displayName={name} avatarUrl={avatarUrl} size="lg" />
          {busy && (
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[var(--bm-surface)]/45 transition-opacity"
            />
          )}
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-accent)] shadow-sm transition group-hover:scale-105"
          >
            <ActionIcon icon={Camera} loading={busy} size={13} />
          </span>
        </button>
        {avatarUrl && menuOpen && (
          <div
            role="menu"
            aria-label={`${label} options`}
            className="absolute left-0 top-full z-20 mt-2 min-w-44 overflow-hidden rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] py-1 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => {
                setMenuOpen(false);
                input.current?.click();
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              <Camera size={14} className="text-[var(--bm-accent)]" aria-hidden="true" />
              Replace picture
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void save(null)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-[var(--bm-negative)] hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              <Trash2 size={14} aria-hidden="true" />
              Remove picture
            </button>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {busy ? (
          <div className="space-y-1.5" role="status" aria-live="polite">
            <p className="text-xs font-medium text-[var(--bm-text)]">{phaseLabel}</p>
            <div
              role="progressbar"
              aria-label={phaseLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress ?? undefined}
              className="h-2 w-full max-w-56 overflow-hidden rounded-full border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)]"
            >
              {progress === null ? (
                <div className="h-full rounded-full bg-[var(--bm-accent)] bm-progress-indeterminate" />
              ) : (
                <div
                  className="h-full rounded-full bg-[var(--bm-accent)] transition-[width] duration-200 ease-out"
                  style={{ width: `${progress}%` }}
                />
              )}
            </div>
          </div>
        ) : (
          <>
            <p className="text-xs font-medium text-[var(--bm-text)]">
              Edit Picture
            </p>
            <p className="text-xs text-[var(--bm-text-muted)]">
              {isPersonalGroupId(groupId)
                ? "Only visible to you."
                : groupId
                  ? "Visible to group members."
                  : "Visible in profile searches."}{" "}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="text-xs text-[var(--bm-negative)]">
            {error}
          </p>
        )}
        {status && (
          <p role="status" className="text-xs">
            {status}
          </p>
        )}
      </div>
    </div>
  );
}
