import { serializeCsv } from "../common/csv";
import { formatIsoDateOnly, formatMinorUnitsAsDecimal } from "../common/importValues";
import { suggestSplitwiseColumnMapping } from "../common/splitwiseTypes";
import { computeSettlementDeltas, validateAndComputeLedgerDeltas } from "../ledger";
import { computeImportedNetDeltas } from "./balances";

type Person = { personId: string; displayName: string };
type Expense = {
  expenseDate: string;
  description: string;
  category: string;
  currency: string;
  totalMinor: number;
  splitMethod: string;
  participants: readonly (Person & { paidMinor: number; shareMinor: number })[];
  importedNet?: { netAllocations: readonly (Person & { netMinor: number })[] };
};
type Repayment = {
  settlementDate: string;
  note: string | null;
  currency: string;
  amountMinor: number;
  fromPersonId: string;
  fromName: string;
  toPersonId: string;
  toName: string;
};

const columns = ["Date", "Description", "Category", "Cost", "Currency"];

// CSV quoting alone doesn't prevent spreadsheets from evaluating formulas.
function textCell(value: string) {
  return /^\s*[=+@-]/.test(value) ? "'" + value : value;
}

function personHeaders(names: Iterable<string>) {
  const used = new Set([...columns.map(c => c.toLowerCase()), "billmatescsvversion", "recordtype", "sourceid"]);
  return Array.from(names, name => {
    const base = textCell(name.trim() || "Member");
    let header = base;
    let suffix = 2;
    while (used.has(header.toLowerCase()) || suggestSplitwiseColumnMapping([header]).ignoredColumns.length) {
      header = base + " (" + suffix++ + ")";
    }
    used.add(header.toLowerCase());
    return header;
  });
}

/** One group, active records only. Keep historical identities separate even when names match. */
export function serializeSplitwiseCsv(
  members: readonly Person[],
  expenses: readonly Expense[],
  settlements: readonly Repayment[],
): string {
  const people = new Map<string, string>();
  function remember({ personId, displayName }: Person) {
    if (!people.has(personId)) people.set(personId, displayName);
  }
  members.forEach(remember);
  const entries = [
    ...expenses.map(e => {
      e.participants.forEach(remember);
      const allocations = e.importedNet?.netAllocations ?? [];
      if (e.splitMethod === "imported_net") allocations.forEach(remember);
      const { netDeltas } = e.splitMethod === "imported_net"
        ? computeImportedNetDeltas(allocations)
        : validateAndComputeLedgerDeltas({
            totalMinor: e.totalMinor, contributions: e.participants, shares: e.participants,
          });
      return {
        date: e.expenseDate, description: e.description, category: e.category || "General",
        cost: e.totalMinor, currency: e.currency, netDeltas,
      };
    }),
    ...settlements.map(s => {
      remember({ personId: s.fromPersonId, displayName: s.fromName });
      remember({ personId: s.toPersonId, displayName: s.toName });
      return {
        date: s.settlementDate, description: s.note || s.fromName + " paid " + s.toName,
        category: "Payment", cost: s.amountMinor, currency: s.currency,
        netDeltas: computeSettlementDeltas(s).netDeltas,
      };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const ids = [...people.keys()];
  const totals = new Map<string, Map<string, number>>();
  function amounts(currency: string, values: Map<string, number>) {
    return ids.map(id => formatMinorUnitsAsDecimal(values.get(id) ?? 0, currency));
  }
  const rows = entries.map(entry => {
    const { currency, netDeltas } = entry;
    const date = formatIsoDateOnly(entry.date);
    if (!date) throw new RangeError("Invalid ledger date.");
    const balances = totals.get(currency) ?? new Map<string, number>();
    totals.set(currency, balances);
    for (const { personId, deltaMinor } of netDeltas) {
      const total = (balances.get(personId) ?? 0) + deltaMinor;
      if (!Number.isSafeInteger(total)) throw new RangeError("Balance exceeds safe precision.");
      balances.set(personId, total);
    }
    return [
      date, textCell(entry.description), textCell(entry.category),
      formatMinorUnitsAsDecimal(entry.cost, currency), currency,
      ...amounts(currency, new Map(netDeltas.map(d => [d.personId, d.deltaMinor]))),
    ];
  });
  for (const [currency, balances] of totals) {
    rows.push(["", "Total balance", "", "", currency, ...amounts(currency, balances)]);
  }
  return serializeCsv([...columns, ...personHeaders(people.values())], rows);
}
