import { useState, type ReactNode } from "react";
import type { SheetPerson } from "../common/AddExpenseSheetShared";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpensePeopleList({
  model,
  included,
  children,
}: {
  model: AddExpenseSheetModel;
  included?: (id: string) => boolean;
  children: (person: SheetPerson, label: string) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState(false);
  // Keep the focused input mounted while someone clears and retypes its value.
  const [editing, setEditing] = useState<string | null>(null);
  const large = model.peoplePool.length >= 8;
  const rows = model.peoplePool.filter(
    (p) =>
      !large ||
      ((!only || !included || editing === p.personId || included(p.personId)) &&
        (p.displayName + " " + model.personLabel(p.personId, p.displayName))
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())),
  );
  return (
    <>
      {large && (
        <div className="flex items-center gap-2 text-sm">
          <input
            type="search"
            autoComplete="off"
            aria-label="Search people"
            placeholder="Search people"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            className="min-w-0 flex-1 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2"
          />
          {included && (
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={only}
                onChange={(e) => setOnly(e.target.checked)}
                className="accent-[var(--bm-accent)]"
              />
              Included only
            </label>
          )}
        </div>
      )}
      <div className="bm-directory divide-y divide-[var(--bm-border)] text-sm">
        {rows.map((person) => (
          <div
            key={person.personId}
            onFocus={(event) => {
              if (event.target instanceof HTMLInputElement) setEditing(person.personId);
            }}
            onBlur={() => setEditing(null)}
          >
            {children(person, model.personLabel(person.personId, person.displayName))}
          </div>
        ))}
        {!rows.length && <p className="p-3 text-[var(--bm-text-muted)]">No matching people</p>}
      </div>
    </>
  );
}
