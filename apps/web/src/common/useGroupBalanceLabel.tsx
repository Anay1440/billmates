import type { GroupSummary } from "@billmates/schemas";
import { BalanceText } from "./BalanceText";
import { formatSignedMultiCurrency } from "./multiCurrency";
import { isPersonalGroupId } from "./personalGroup";
import { useDirectoryAmounts } from "./useDirectoryAmounts";
import { useAppShell } from "../components/AppShell";

export function useGroupBalanceLabel(groups: readonly GroupSummary[]) {
  const { account } = useAppShell();
  const directoryAmounts = useDirectoryAmounts(groups);

  function balanceLabel(group: GroupSummary) {
    if (isPersonalGroupId(group.groupId)) return "Private";
    const entries = directoryAmounts(group);
    if (!entries) return "Loading…";
    const formatted = formatSignedMultiCurrency({
      entries,
      displayCurrency: account.defaultCurrency,
      positivePrefix: "You are owed",
      negativePrefix: "You owe",
    });
    return <BalanceText balance={formatted} />;
  }

  return { balanceLabel, directoryAmounts };
}
