import { LedgerHistoryList } from "../common/LedgerHistoryList";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function GroupHistory({ model }: { model: GroupsPageModel }) {
  const { setInspectedExpense, setInspectedSettlement, isMePerson, shortName, ledger } = model;
  return (
    <LedgerHistoryList
      groups={ledger.groups}
      isMePerson={isMePerson}
      shortName={shortName}
      onSelectExpense={setInspectedExpense}
      onSelectSettlement={setInspectedSettlement}
    />
  );
}
