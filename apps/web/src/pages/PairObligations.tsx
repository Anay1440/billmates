import { simplifyBalances, type CurrencyCode } from "@billmates/core";
import { formatMultiCurrencySum, groupObligationsByPair } from "../common/multiCurrency";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function PairObligations({ model }: { model: GroupsPageModel }) {
  const { selectedGroup, members, groupBalances, groupRateInfo, isMePerson, shortName } = model;
  if (!selectedGroup) return null;
  return (
    <div className="rounded-xl bg-[var(--bm-surface-subtle)] px-4 py-3 text-xs space-y-1">
      <div className="font-semibold text-[var(--bm-text)]">Suggested transfers (simplified)</div>
      {groupObligationsByPair(
        Array.from(new Set(groupBalances.map((b) => b.currency))).flatMap((currency) =>
          simplifyBalances(groupBalances.filter((b) => b.currency === currency)).map((t) => {
            const fromMember = members.find((m) => m.personId === t.fromPersonId);
            const toMember = members.find((m) => m.personId === t.toPersonId);
            return {
              fromPersonId: t.fromPersonId,
              fromName: fromMember?.displayName ?? t.fromPersonId,
              toPersonId: t.toPersonId,
              toName: toMember?.displayName ?? t.toPersonId,
              currency,
              amountMinor: t.amountMinor,
            };
          }),
        ),
        selectedGroup.defaultCurrency,
      ).map((pair) => {
        const aIsMe = isMePerson(
          pair.personAId,
          members.find((m) => m.personId === pair.personAId)?.uid ?? null,
        );
        const bIsMe = isMePerson(
          pair.personBId,
          members.find((m) => m.personId === pair.personBId)?.uid ?? null,
        );
        const aToB = pair.amounts
          .filter((a) => a.signedMinor > 0)
          .map((a) => ({
            currency: a.currency,
            amountMinor: a.signedMinor,
          }));
        const bToA = pair.amounts
          .filter((a) => a.signedMinor < 0)
          .map((a) => ({
            currency: a.currency,
            amountMinor: -a.signedMinor,
          }));
        const formatSide = (
          fromIsMe: boolean,
          fromName: string,
          toIsMe: boolean,
          toName: string,
          amounts: ReadonlyArray<{
            readonly currency: CurrencyCode;
            readonly amountMinor: number;
          }>,
        ) => {
          const sum = formatMultiCurrencySum({
            amounts,
            displayCurrency: selectedGroup.defaultCurrency,
            snapshot: groupRateInfo,
          });
          const fromLabel = fromIsMe ? "You" : shortName(fromName);
          const toLabel = toIsMe ? "you" : shortName(toName);
          return `${fromLabel} ${fromIsMe ? "owe" : "owes"} ${toLabel} ${sum.text}`;
        };
        return (
          <div key={pair.pairKey} className="text-[var(--bm-text-muted)]">
            {aToB.length > 0 && bToA.length > 0
              ? `${formatSide(aIsMe, pair.personAName, bIsMe, pair.personBName, aToB)} · ${formatSide(bIsMe, pair.personBName, aIsMe, pair.personAName, bToA)}`
              : aToB.length > 0
                ? formatSide(aIsMe, pair.personAName, bIsMe, pair.personBName, aToB)
                : formatSide(bIsMe, pair.personBName, aIsMe, pair.personAName, bToA)}
          </div>
        );
      })}
    </div>
  );
}
