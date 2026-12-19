import { GroupHeader } from "./GroupHeader";
import { GroupLedger } from "./GroupLedger";
import type { GroupsPageModel } from "./useGroupsPageModel";

export function SelectedGroup({ model }: { model: GroupsPageModel }) {
  const { settingsOpen } = model;
  return (
    <section aria-label="Selected group details" className="space-y-5">
      <GroupHeader model={model} />

      {!settingsOpen && <GroupLedger model={model} />}
    </section>
  );
}
