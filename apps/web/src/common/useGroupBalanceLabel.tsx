import type { ExchangeRateSnapshotLike } from "@billmates/core";
import type { BalanceRecord, GroupSummary } from "@billmates/schemas";
import { BalanceText } from "./BalanceText";
import { formatSignedMultiCurrency } from "./multiCurrency";
import { isPersonalGroupId } from "./personalGroup";
import { useDirectoryAmounts, usesDirectPairs } from "./useDirectoryAmounts";
import { useAppShell } from "../components/AppShell";

export function useGroupBalanceLabel(
  groups: readonly GroupSummary[],
  homeBalances?: readonly BalanceRecord[] | null,
  snapshot?: ExchangeRateSnapshotLike | null,
) {
  const { account } = useAppShell();
  const directoryAmounts = useDirectoryAmounts(groups, homeBalances !== undefined);

  return (group: GroupSummary) => {
    if (isPersonalGroupId(group.groupId)) return "Private";
    const entries =
      homeBalances !== undefined && !usesDirectPairs(group, account.uid)
        ? homeBalances
            ?.filter((b) => b.groupId === group.groupId)
            .map((b) => ({ currency: b.currency, amountMinor: b.netMinor }))
        : directoryAmounts(group);
    if (!entries) return "Loading…";
    const formatted = formatSignedMultiCurrency({
      entries,
      displayCurrency: account.defaultCurrency,
      snapshot,
      positivePrefix: "You are owed",
      negativePrefix: "You owe",
    });
    return <BalanceText balance={formatted} />;
  };
}
