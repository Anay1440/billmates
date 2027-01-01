import { useState } from "react";
import { isCacheableAvatarUrl } from "./avatarCache";

export function UserAvatar({
  displayName,
  avatarUrl,
  size = "md",
}: {
  displayName: string;
  avatarUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const initials =
    displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "BM";

  const sizeClass =
    size === "xs"
      ? "h-6 w-6 text-[10px]"
      : size === "sm"
        ? "h-8 w-8 text-xs"
        : size === "lg"
          ? "h-12 w-12 text-base"
          : "h-9 w-9 text-sm";

  const [failed, setFailed] = useState<string>();
  if (avatarUrl && avatarUrl !== failed) {
    return (
      <img
        src={avatarUrl}
        crossOrigin={isCacheableAvatarUrl(avatarUrl) ? "anonymous" : undefined}
        referrerPolicy="no-referrer"
        onError={() => setFailed(avatarUrl)}
        alt=""
        className={`${sizeClass} shrink-0 rounded-full object-cover border border-[var(--bm-border)]`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-full font-semibold`}
      style={{
        backgroundColor: "var(--bm-accent-soft)",
        color: "var(--bm-accent)",
      }}
    >
      {initials}
    </span>
  );
}
