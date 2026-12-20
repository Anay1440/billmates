import { Download } from "lucide-react";
import { Link } from "react-router";
import { usePwaInstall } from "../common/usePwaInstall";

export function MobileInstallLink() {
  const { isInstalled } = usePwaInstall();

  if (isInstalled) return null;

  return (
    <Link
      to="/app/settings?section=device"
      aria-label="Install BillMates app"
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--bm-border)] bg-[var(--bm-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--bm-accent)] transition-colors hover:bg-[var(--bm-surface-subtle)]"
    >
      <Download size={14} aria-hidden="true" />
      <span>Install</span>
    </Link>
  );
}
