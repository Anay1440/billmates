import { formatMinorUnits, type CurrencyCode } from "@billmates/core";
import { Fragment } from "react";
import type { formatSignedMultiCurrency } from "./multiCurrency";

export function BalanceText({
  balance,
  isSelf = true,
}: {
  balance: ReturnType<typeof formatSignedMultiCurrency>;
  isSelf?: boolean;
}) {
  if (!balance) return <>Settled</>;
  return (
    <>
      {balance.parts.map(({ label, amount, tone }, index) => (
        <Fragment key={index}>
          {label}
          <span className={tone === "neutral" ? undefined : balanceColor(tone === "negative" && isSelf)}>
            {amount}
          </span>
        </Fragment>
      ))}
    </>
  );
}

export function balanceColor(viewerOwes: boolean) {
  return viewerOwes ? "text-[var(--bm-negative)]" : "text-[var(--bm-positive)]";
}

export function ExpenseBalance({
  net,
  currency,
  positiveLabel = "You are owed",
}: {
  net: number;
  currency: CurrencyCode;
  positiveLabel?: string;
}) {
  return (
    <>
      {net > 0 ? positiveLabel : "You owe"}{" "}
      <span className={balanceColor(net < 0)}>{formatMinorUnits(Math.abs(net), currency)}</span>
    </>
  );
}
