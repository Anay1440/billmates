import { expect, it } from "vitest";
import { isEmptyGroupLedger } from "../../apps/web/src/pages/isEmptyGroupLedger";

const empty = {
  isOnline: true,
  loading: false,
  loadingMore: false,
  refreshingHistory: false,
  loadError: false,
  canLoadMore: false,
  activeFilters: false,
  search: "",
  expenses: [],
  settlements: [],
};

it("recognizes a confirmed empty group ledger", () => {
  expect(isEmptyGroupLedger(empty)).toBe(true);
});

it.each([
  { isOnline: false },
  { loading: true },
  { loadingMore: true },
  { refreshingHistory: true },
  { loadError: true },
  { canLoadMore: true },
  { activeFilters: true },
  { search: "lunch" },
])("does not infer an empty ledger with %o", (change) => {
  expect(isEmptyGroupLedger({ ...empty, ...change })).toBe(false);
});
