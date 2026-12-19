import type { SettlementRecord } from "@billmates/schemas";

// Repeated appearances of one person in the ledger are not name collisions.
export function compactNames(names: string[]) {
  const labels = new Map<string, string>();
  const counts = new Map<string, number>();
  const initials = new Map<string, number>();
  for (const name of new Set(names)) {
    const parts = name.trim().split(/\s+/);
    const first = parts[0]!;
    const last = parts.at(-1)!;
    const label =
      parts.length > 1
        ? first + " " + Array.from(last)[0]?.toUpperCase() + "."
        : first;
    labels.set(name, label);
    const key = first.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
    initials.set(
      label.toLowerCase(),
      (initials.get(label.toLowerCase()) ?? 0) + 1,
    );
  }
  return (name: string) => {
    const first = name.trim().split(/\s+/)[0]!;
    if ((counts.get(first.toLowerCase()) ?? 0) < 2) return first;
    const label = labels.get(name) ?? name;
    return (initials.get(label.toLowerCase()) ?? 0) > 1 ? name : label;
  };
}

export function createPersonLabeler(
  names: readonly string[],
  isSelf: (personId: string) => boolean,
  selfLabel = "you",
) {
  const format = compactNames([...names]);
  return (personId: string, name: string) =>
    isSelf(personId) ? selfLabel : format(name);
}

export function settlementNames(settlements: SettlementRecord[]) {
  const byScope = new Map<string, string[]>();
  for (const s of settlements) {
    const names = byScope.get(s.scopeId) ?? [];
    names.push(s.fromName, s.toName);
    byScope.set(s.scopeId, names);
  }
  const formatters = new Map(
    Array.from(byScope, ([id, names]) => [id, compactNames(names)]),
  );

  return (scopeId: string, name: string) =>
    formatters.get(scopeId)?.(name) ?? name;
}
