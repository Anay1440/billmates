export interface LedgerContribution {
  readonly personId: string;
  readonly paidMinor: number;
}

export interface LedgerShare {
  readonly personId: string;
  readonly shareMinor: number;
}

export interface NetBalanceDelta {
  readonly personId: string;
  readonly deltaMinor: number;
}

export interface PairBalanceDelta {
  readonly pairKey: string;
  readonly personLow: string;
  readonly personHigh: string;
  /** Positive means personHigh owes personLow; negative means personLow owes personHigh. */
  readonly deltaMinor: number;
}

export interface ComputedLedgerDeltas {
  readonly netDeltas: readonly NetBalanceDelta[];
  readonly pairDeltas: readonly PairBalanceDelta[];
}

export interface SimplifiedDebt {
  readonly fromPersonId: string;
  readonly toPersonId: string;
  readonly amountMinor: number;
}

export interface ExpenseItemInput {
  readonly description?: string;
  readonly amountMinor: number;
  readonly participantIds: readonly string[];
}

export interface ItemizedExpenseInput {
  readonly items: readonly ExpenseItemInput[];
  readonly discountMinor?: number;
  readonly taxMinor?: number;
  readonly tipMinor?: number;
  readonly participantOrder?: readonly string[];
  readonly adjustmentAllocations?: {
    readonly discount?: readonly LedgerShare[];
    readonly tax?: readonly LedgerShare[];
    readonly tip?: readonly LedgerShare[];
  };
}

export interface ComputedItemizedExpense {
  readonly totalMinor: number;
  readonly itemsSubtotalMinor: number;
  readonly shares: readonly LedgerShare[];
  readonly subtotals: Readonly<Record<string, number>>;
}
