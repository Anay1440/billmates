import { Loader2, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

export function Spinner({ size = 14, className = "" }: { size?: number; className?: string }) {
  return (
    <Loader2
      size={size}
      aria-hidden="true"
      className={`animate-spin shrink-0 ${className}`.trim()}
    />
  );
}

export function ActionIcon({
  icon: Icon,
  loading = false,
  size = 14,
  className = "",
}: {
  icon: LucideIcon;
  loading?: boolean;
  size?: number;
  className?: string;
}) {
  if (loading) {
    return <Spinner size={size} className={className} />;
  }
  return <Icon size={size} aria-hidden="true" className={`shrink-0 ${className}`.trim()} />;
}

export function IconButton({
  label,
  desktopLabel,
  showLabel = false,
  showLabelOnDesktop = false,
  icon,
  loading = false,
  size = 15,
  variant = "default",
  disabled,
  className = "",
  type = "button",
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label" | "title"> & {
  label: string;
  desktopLabel?: string;
  showLabel?: boolean;
  showLabelOnDesktop?: boolean;
  icon: LucideIcon;
  loading?: boolean;
  size?: number;
  variant?: "default" | "primary" | "danger" | "soft";
}) {
  const variantClasses =
    variant === "primary"
      ? "bg-[var(--bm-accent)] text-[var(--bm-on-accent)] hover:bg-[var(--bm-accent-hover)]"
      : variant === "danger"
        ? "border border-[var(--bm-negative)] text-[var(--bm-negative)] hover:bg-[var(--bm-surface-subtle)]"
        : variant === "soft"
          ? "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)] hover:opacity-90"
          : "border border-[var(--bm-border)] text-[var(--bm-text)] hover:bg-[var(--bm-surface-subtle)]";
  const layoutClasses = showLabel
    ? "gap-1.5 px-3 text-xs font-semibold"
    : showLabelOnDesktop
      ? "w-9 gap-1.5 md:w-auto md:px-3 md:text-xs md:font-semibold"
      : "w-9";

  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={`inline-flex h-9 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${layoutClasses} ${variantClasses} ${className}`.trim()}
      {...rest}
    >
      <ActionIcon icon={icon} loading={loading} size={size} />
      {showLabel ? (
        <span className="whitespace-nowrap">{desktopLabel ?? label}</span>
      ) : showLabelOnDesktop ? (
        <span className="hidden md:inline whitespace-nowrap">{desktopLabel ?? label}</span>
      ) : null}
    </button>
  );
}
