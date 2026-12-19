import { Activity, Home, Plus, UserPlus, Users } from "lucide-react";
import { NavLink } from "react-router";
import type { useShellSession } from "./useShellSession";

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
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-center border-t border-[var(--bm-border)] bg-[var(--bm-surface)] px-2 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] md:hidden"
    >
      <NavLink
        to="/app/home"
        className={({ isActive }) =>
          `flex flex-col items-center gap-0.5 py-1 text-[11px] font-semibold ${
            isActive ? "text-[var(--bm-accent)]" : "text-[var(--bm-text-muted)]"
          }`
        }
      >
        <Home size={20} aria-hidden="true" />
        <span>Home</span>
      </NavLink>

      <NavLink
        to="/app/groups"
        className={({ isActive }) =>
          `flex flex-col items-center gap-0.5 py-1 text-[11px] font-semibold ${
            isActive ? "text-[var(--bm-accent)]" : "text-[var(--bm-text-muted)]"
          }`
        }
      >
        <Users size={20} aria-hidden="true" />
        <span>Groups</span>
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

      <NavLink
        to="/app/friends"
        className={({ isActive }) =>
          `flex flex-col items-center gap-0.5 py-1 text-[11px] font-semibold ${
            isActive ? "text-[var(--bm-accent)]" : "text-[var(--bm-text-muted)]"
          }`
        }
      >
        <UserPlus size={20} aria-hidden="true" />
        <span>Friends</span>
      </NavLink>

      <NavLink
        to="/app/activity"
        className={({ isActive }) =>
          `flex flex-col items-center gap-0.5 py-1 text-[11px] font-semibold ${
            isActive ? "text-[var(--bm-accent)]" : "text-[var(--bm-text-muted)]"
          }`
        }
      >
        <Activity size={20} aria-hidden="true" />
        <span>Activity</span>
      </NavLink>
    </nav>
  );
}
