import { Activity, Home, Plus, UserPlus, Users } from "lucide-react";
import { NavLink } from "react-router";
import type { useShellSession } from "./useShellSession";

const navItems = [
  { to: "/app/home", label: "Home", Icon: Home },
  { to: "/app/groups", label: "Groups", Icon: Users },
] as const;

const secondaryNavItems = [
  { to: "/app/friends", label: "Friends", Icon: UserPlus },
  { to: "/app/activity", label: "Activity", Icon: Activity },
] as const;

const iconLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex h-12 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] leading-tight transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bm-focus)] ${
    isActive
      ? "bg-[var(--bm-accent-soft)] font-semibold text-[var(--bm-accent)]"
      : "font-medium text-[var(--bm-text-muted)] hover:text-[var(--bm-text)]"
  }`;

export function ShellNavigation({
  openAddExpense,
  currentGroup,
}: { currentGroup: ReturnType<typeof useShellSession>["groups"][number] | undefined } & Pick<
  ReturnType<typeof useShellSession>,
  "openAddExpense"
>) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
      <nav
        aria-label="Mobile navigation"
        className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 items-center gap-1 rounded-full border border-[var(--bm-border)]/70 p-1.5 shadow-[0_8px_30px_rgb(0,0,0,0.12)] backdrop-blur-xl"
        style={{
          backgroundColor: "color-mix(in srgb, var(--bm-surface-elevated) 82%, transparent)",
        }}
      >
        {navItems.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} className={iconLinkClass}>
            {({ isActive }) => (
              <>
                <Icon size={20} strokeWidth={isActive ? 2.25 : 1.85} aria-hidden="true" />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}

        <div className="flex justify-center">
          <button
            type="button"
            aria-label="Add expense"
            onClick={(event) => openAddExpense(currentGroup?.groupId ?? null, event.currentTarget)}
            className="flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bm-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bm-surface-elevated)] cursor-pointer"
            style={{
              backgroundColor: "var(--bm-accent)",
              color: "var(--bm-on-accent)",
            }}
          >
            <Plus size={22} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </div>

        {secondaryNavItems.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} className={iconLinkClass}>
            {({ isActive }) => (
              <>
                <Icon size={20} strokeWidth={isActive ? 2.25 : 1.85} aria-hidden="true" />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
