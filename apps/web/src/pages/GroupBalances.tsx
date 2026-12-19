import { formatSignedMultiCurrency, groupBalancesByPerson } from "../common/multiCurrency";
import { MemberBalances } from "./MemberBalances";
import { PairObligations } from "./PairObligations";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function GroupBalances({ model }: { model: GroupsPageModel }) {
  const {
    selectedGroup,
    isActiveMember,
    obligations,
    setObligations,
    groupBalances,
    pairBalances,
    groupRateInfo,
    isMePerson,
    shortName,
  } = model;
  if (!selectedGroup) return null;
  return (
    <>
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-bold">{obligations ? "Who owes whom" : "Balances"}</h3>
          <div
            role="group"
            aria-label="Balance view"
            className="flex rounded-xl bg-[var(--bm-surface-subtle)] p-1"
          >
            {["Obligations", "Balances"].map((label, i) => (
              <button
                type="button"
                key={label}
                aria-pressed={obligations === (i === 0)}
                onClick={() => setObligations(i === 0)}
                className="cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold aria-pressed:bg-[var(--bm-surface)] aria-pressed:shadow-sm"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {(
          obligations && !(selectedGroup.simplifyDebts && isActiveMember)
            ? pairBalances.every((p) => p.amountMinor === 0)
            : groupBalances.every((b) => b.netMinor === 0)
        ) ? (
          <p className="mt-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-4 py-3 text-xs text-[var(--bm-text-muted)]">
            All settled up in {selectedGroup.name}.
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {!obligations ? (
              <ul className="divide-y divide-[var(--bm-border)] rounded-xl border border-[var(--bm-border)]">
                {groupBalancesByPerson(groupBalances, selectedGroup.defaultCurrency).map((person) => {
                  const formatted = formatSignedMultiCurrency({
                    entries: person.entries,
                    displayCurrency: selectedGroup.defaultCurrency,
                    snapshot: groupRateInfo,
                    positivePrefix: "Is owed",
                    negativePrefix: "Owes",
                  });
                  if (!formatted) return null;
                  return (
                    <li
                      key={person.personId}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                    >
                      <span className="font-medium">
                        {isMePerson(person.personId, person.uid)
                          ? `${shortName(person.displayName)} (You)`
                          : shortName(person.displayName)}
                      </span>
                      <span
                        className={`text-right text-xs font-semibold ${
                          formatted.tone === "positive"
                            ? "text-[var(--bm-positive)]"
                            : formatted.tone === "negative"
                              ? "text-[var(--bm-negative)]"
                              : "text-[var(--bm-text-muted)]"
                        }`}
                      >
                        {formatted.text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <>
                {" "}
                {selectedGroup.simplifyDebts && isActiveMember ? (
                  <PairObligations model={model} />
                ) : (
                  <MemberBalances model={model} />
                )}
              </>
            )}{" "}
          </div>
        )}
      </div>
    </>
  );
}
