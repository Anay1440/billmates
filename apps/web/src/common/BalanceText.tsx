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
          <AmountText text={amount} owes={tone === "neutral" ? null : tone === "negative" && isSelf} />
        </Fragment>
      ))}
    </>
  );
}

export function balanceColor(viewerOwes: boolean) {
  return viewerOwes ? "text-[var(--bm-negative)]" : "text-[var(--bm-positive)]";
}

/** Keep the operators between formatted currency amounts in the label color. */
export function AmountText({ text, owes }: { text: string; owes: boolean | null }) {
  if (owes === null) return <>{text}</>;
  return (
    <>
      {text.split(/ (\+|≈) /).map((part, index) =>
        index % 2 ? ` ${part} ` : <span key={index} className={balanceColor(owes)}>{part}</span>,
      )}
    </>
  );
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
