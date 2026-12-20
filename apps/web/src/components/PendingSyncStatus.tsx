import { Link, useLocation } from "react-router";
import type { PendingExpenseDraft } from "../offline/db";

export function PendingSyncStatus({
  drafts,
  uid,
}: {
  drafts: readonly PendingExpenseDraft[];
  uid: string;
}) {
  const { pathname } = useLocation();
  const latest = drafts[0];
  if (!latest || latest.uid !== uid) return null;
  const review = drafts.filter((draft) => draft.status === "needs_review").length;
  return (
    <>
      <span className="rounded-full bg-[var(--bm-accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--bm-accent)]">
        {review ? `${review} needs review` : `${drafts.length} pending sync`}
      </span>
      {pathname.split("/").includes("settings") && (
        <Link to="/app/activity" className="min-w-0 max-w-full truncate font-medium underline">
          {latest.displaySummary.description}
        </Link>
      )}
    </>
  );
}
