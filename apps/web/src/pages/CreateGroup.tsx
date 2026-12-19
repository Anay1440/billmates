import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@billmates/core";
import { ArrowLeft, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import { Spinner } from "../common/ActionButton";
import { isLocalBuild } from "../common/emulatorHost";
import { Select, SelectItem } from "../common/Controls";
import { Switch } from "../common/Switch";
import { MemberCombobox } from "../components/MemberCombobox";
import { useAuth } from "../context/AuthContext";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function CreateGroup({ model }: { model: GroupsPageModel }) {
  const { sendFriendRequest } = useAuth();
  const {
    account,
    friends,
    discoverProfile,
    groupName,
    setGroupName,
    groupCurrency,
    setGroupCurrency,
    simplifyDebts,
    setSimplifyDebts,
    pendingMembers,
    setPendingMembers,
    formError,
    submitting,
    closeCreateDialog,
    addGuestMember,
    addSampleMembers,
    addFoundProfile,
    handleCreateSubmit,
  } = model;

  const existingUids = useMemo(() => {
    const uids = new Set<string>([account.uid]);
    for (const member of pendingMembers) {
      if (member.payload.kind === "user") {
        uids.add(member.payload.uid);
      }
    }
    return uids;
  }, [account.uid, pendingMembers]);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link className="bm-back" to="/app/groups" replace>
        <ArrowLeft size={16} />
        All groups
      </Link>
      <section
        aria-labelledby="create-group-title"
        className="rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 sm:p-6"
      >
        <h1 id="create-group-title" className="text-2xl font-bold tracking-tight">
          Create group
        </h1>
        {formError ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--bm-negative)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--bm-negative)]"
          >
            {formError}
          </div>
        ) : null}

        <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="group-name" className="block text-sm font-medium">
              Group name
            </label>
            <input
              autoComplete="off"
              id="group-name"
              type="search"
              required
              maxLength={80}
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="Goa trip"
              className="mt-1.5 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="group-currency" className="block text-sm font-medium">
              Default currency
            </label>
            <Select
              id="group-currency"
              value={groupCurrency}
              onValueChange={(next) => setGroupCurrency(next as CurrencyCode)}
              className="mt-1.5 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-sm"
            >
              {SUPPORTED_CURRENCIES.map((currency) => (
                <SelectItem key={currency.code} value={currency.code}>
                  {currency.code} — {currency.name}
                </SelectItem>
              ))}
            </Select>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="create-group-simplify-debts"
              className="text-sm font-medium cursor-pointer"
            >
              Simplify debts
            </label>
            <Switch
              id="create-group-simplify-debts"
              checked={simplifyDebts}
              onCheckedChange={setSimplifyDebts}
            />
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="create-group-member" className="text-sm font-semibold">
                Members
              </label>
              {isLocalBuild() ? (
                <button
                  type="button"
                  onClick={addSampleMembers}
                  className="rounded-lg bg-[var(--bm-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--bm-accent)] cursor-pointer"
                >
                  + Add Priya & Dev (test members)
                </button>
              ) : null}
            </div>

            <MemberCombobox
              id="create-group-member"
              label="Add member"
              currentUid={account.uid}
              friends={friends}
              existingUids={existingUids}
              requireFriendship
              discoverProfile={discoverProfile}
              onSendFriendRequest={async (profile) => {
                await sendFriendRequest({ targetUid: profile.uid });
              }}
              onSelectMember={(member, profile) => {
                if (member.kind === "user" && profile) {
                  addFoundProfile(profile);
                } else if (member.kind === "guest") {
                  addGuestMember(member.displayName);
                }
              }}
            />

            {pendingMembers.length > 0 ? (
              <ul className="space-y-1.5">
                {pendingMembers.map((member) => (
                  <li
                    key={member.key}
                    className="flex items-center justify-between rounded-lg bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold">{member.label}</span>{" "}
                      <span className="text-[var(--bm-text-muted)]">· {member.sublabel}</span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${member.label}`}
                      onClick={() =>
                        setPendingMembers((prev) => prev.filter((item) => item.key !== member.key))
                      }
                      className="text-[var(--bm-text-muted)] hover:text-[var(--bm-negative)] cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--bm-text-muted)]">
                You ({account.displayName}) are included automatically.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeCreateDialog}
              className="rounded-xl border border-[var(--bm-border)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--bm-surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              aria-busy={submitting || undefined}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              style={{
                backgroundColor: "var(--bm-accent)",
                color: "var(--bm-on-accent)",
              }}
            >
              {submitting ? <Spinner size={14} /> : null}
              <span>{submitting ? "Creating…" : "Create group"}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
