import { type CurrencyCode } from "@billmates/core";
import { formatMultiCurrencySum, groupObligationsByPair } from "../common/multiCurrency";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function MemberBalances({ model }: { model: GroupsPageModel }) {
  const { selectedGroup, members, pairBalances, groupRateInfo, isMePerson, shortName } = model;
  if (!selectedGroup) return null;
  return (
    <div className="space-y-1">
      {groupObligationsByPair(
        pairBalances
          .filter((p) => p.amountMinor !== 0)
          .map((p) => {
            const fromIsLow = p.amountMinor < 0;
            return {
              fromPersonId: fromIsLow ? p.personLow : p.personHigh,
              fromName: fromIsLow ? p.personLowName : p.personHighName,
              toPersonId: fromIsLow ? p.personHigh : p.personLow,
              toName: fromIsLow ? p.personHighName : p.personLowName,
              currency: p.currency,
              amountMinor: Math.abs(p.amountMinor),
            };
          }),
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
        const renderSide = (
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
          const amountToneClass = fromIsMe
            ? "text-[var(--bm-negative)]"
            : "text-[var(--bm-positive)]";
          return (
            <>
              {`${fromLabel} ${fromIsMe ? "owe" : "owes"} ${toLabel} `}
              <span className={`font-semibold ${amountToneClass}`}>{sum.text}</span>
            </>
          );
        };
        return (
          <div key={pair.pairKey} className="text-[var(--bm-text-muted)]">
            {aToB.length > 0 && bToA.length > 0 ? (
              <>
                {renderSide(aIsMe, pair.personAName, bIsMe, pair.personBName, aToB)}
                {" · "}
                {renderSide(bIsMe, pair.personBName, aIsMe, pair.personAName, bToA)}
              </>
            ) : aToB.length > 0 ? (
              renderSide(aIsMe, pair.personAName, bIsMe, pair.personBName, aToB)
            ) : (
              renderSide(bIsMe, pair.personBName, aIsMe, pair.personAName, bToA)
            )}
          </div>
        );
      })}
    </div>
  );
}
