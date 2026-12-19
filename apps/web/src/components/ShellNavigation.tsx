import { Activity, Home, Plus, UserPlus, Users } from "lucide-react";
import { NavLink } from "react-router";
import type { useShellSession } from "./useShellSession";

const iconLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex h-11 items-center justify-center ${
    isActive ? "text-[var(--bm-accent)]" : "text-[var(--bm-text-muted)]"
  }`;

export function ShellNavigation({
  openAddExpense,
  currentGroup,
}: { currentGroup: ReturnType<typeof useShellSession>["groups"][number] | undefined } & Pick<
  ReturnType<typeof useShellSession>,
  "openAddExpense"
>) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-center border-t border-[var(--bm-border)] bg-[var(--bm-surface)] px-2 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] md:hidden"
    >
      <NavLink to="/app/home" aria-label="Home" className={iconLinkClass}>
        <Home size={22} aria-hidden="true" />
      </NavLink>

      <NavLink to="/app/groups" aria-label="Groups" className={iconLinkClass}>
        <Users size={22} aria-hidden="true" />
      </NavLink>

      <div className="flex justify-center">
        <button
          type="button"
          aria-label="Add expense"
          onClick={(event) => openAddExpense(currentGroup?.groupId ?? null, event.currentTarget)}
          className="flex h-11 w-11 items-center justify-center rounded-full shadow-sm cursor-pointer"
          style={{
            backgroundColor: "var(--bm-accent)",
            color: "var(--bm-on-accent)",
          }}
        >
          <Plus size={22} aria-hidden="true" />
        </button>
      </div>

      <NavLink to="/app/friends" aria-label="Friends" className={iconLinkClass}>
        <UserPlus size={22} aria-hidden="true" />
      </NavLink>

      <NavLink to="/app/activity" aria-label="Activity" className={iconLinkClass}>
        <Activity size={22} aria-hidden="true" />
      </NavLink>
    </nav>
  );
}
