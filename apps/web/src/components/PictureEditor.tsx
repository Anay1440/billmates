import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { ActionIcon } from "../common/ActionButton";
import { isPersonalGroupId } from "@billmates/core";
import { PICTURE_SIZE, type SetPictureInput } from "@billmates/schemas";
import { callBackend, formatFirebaseError } from "../context/AuthContext";
import { UserAvatar } from "../common/UserAvatar";

async function cropPicture(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 ** 2
  ) {
    throw new Error("Choose a JPEG, PNG or WebP up to 10 MB.");
  }
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("Unable to open this picture. Try another file.");
  });
  try {
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = PICTURE_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Unable to prepare picture.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, PICTURE_SIZE, PICTURE_SIZE);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      PICTURE_SIZE,
      PICTURE_SIZE,
    );
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1]!;
  } finally {
    image.close();
  }
}

export function PictureEditor({
  name,
  avatarUrl,
  groupId,
}: {
  name: string;
  avatarUrl?: string | null;
  groupId?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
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
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const jpeg = file ? await cropPicture(file) : null;
      await callBackend<SetPictureInput, unknown>("setPicture", {
        groupId,
        jpeg,
        retryKey: crypto.randomUUID(),
      });
      setStatus(label + (file ? " saved." : " removed."));
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="my-4 flex items-center gap-3">
      <div ref={menuRef} className="relative shrink-0">
        <input
          ref={input}
          hidden
          type="file"
          aria-label={label}
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void save(file);
          }}
        />
        <button
          type="button"
          disabled={busy}
          aria-label={avatarUrl ? `${label} options` : `Add ${label.toLowerCase()}`}
          aria-haspopup={avatarUrl ? "menu" : undefined}
          aria-expanded={avatarUrl ? menuOpen : undefined}
          onClick={() => {
            if (avatarUrl) setMenuOpen((prev) => !prev);
            else input.current?.click();
          }}
          className="group relative block rounded-full cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-accent)]"
        >
          <UserAvatar displayName={name} avatarUrl={avatarUrl} size="lg" />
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
      <div className="min-w-0">
        <p className="text-xs font-medium text-[var(--bm-text)]">
          {busy ? "Saving…" : `Click picture to ${avatarUrl ? "change or remove" : "add"}`}
        </p>
        <p className="text-xs text-[var(--bm-text-muted)]">
          {isPersonalGroupId(groupId)
            ? "Only visible to you."
            : groupId
              ? "Visible to group members."
              : "Visible in profile searches."}{" "}
          Pictures are cropped to the center.
        </p>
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
