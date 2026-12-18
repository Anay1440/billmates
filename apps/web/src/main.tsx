import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Minus, Plus, RotateCcw, Sun, Moon, UsersRound } from "lucide-react";
import { splitEqually } from "@billmates/core";
import { previewAmount } from "@billmates/schemas";
import { accents } from "@billmates/themes";
import "@fontsource-variable/dm-sans";
import "./style.css";

const format = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
function App() {
  const [amount, setAmount] = useState("900");
  const [count, setCount] = useState(3);
  const [dark, setDark] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const parsed = previewAmount.safeParse(
    /^\d+(\.\d{0,2})?$/.test(amount) ? Math.round(Number(amount) * 100) : NaN,
  );
  const shares = parsed.success ? splitEqually(parsed.data, count) : [];
  const first = shares[0];
  const last = shares.at(-1);
  const uneven = first !== last;
  return (
    <div
      className="page"
      data-dark={dark}
      style={{ color: accents.Graphite[dark ? 1 : 0] }}
    >
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img width="52" height="52" src="/CroppedBillMates.png" alt="" />
          BillMates
        </div>
        <button
          aria-label="Toggle dark mode"
          aria-pressed={dark}
          onClick={() => setDark(!dark)}
        >
          {dark ? <Sun /> : <Moon />}
        </button>
      </header>
      <main>
        <section>
          <h1>
            Split the bill.
            <br />
            <span>Keep it simple.</span>
          </h1>
          <p>
            Out for lunch or away for the weekend? Enter the total and see
            everyone’s share.
          </p>
        </section>
        <section className="slip" aria-label="Split calculator">
          <div className="flex items-center justify-between">
            <h2>Quick split</h2>
            <button
              aria-label="Reset split"
              onClick={() => {
                setAmount("900");
                setCount(3);
              }}
            >
              <RotateCcw size={19} />
            </button>
          </div>
          <label htmlFor="amount">Bill total</label>
          <div className="amount flex items-center gap-2">
            ₹
            <input
              id="amount"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              maxLength={9}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="people flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UsersRound size={20} />
              People
            </div>
            <div className="flex items-center gap-3">
              <button
                aria-label="Remove person"
                disabled={count <= 2}
                onClick={() => setCount(count - 1)}
              >
                <Minus size={18} />
              </button>
              <strong>{count}</strong>
              <button
                aria-label="Add person"
                disabled={count >= 99}
                onClick={() => setCount(count + 1)}
              >
                <Plus size={18} />
              </button>
            </div>
          </div>
          <output aria-live="polite">
            {first === undefined || last === undefined ? (
              "Enter ₹0.01 to ₹999,999.99 with up to two decimal places."
            ) : uneven ? (
              <>
                {[first, last].map((value) => (
                  <div className="result" key={value}>
                    <span>{shares.filter((n) => n === value).length} ×</span>{" "}
                    {format.format(value / 100)}
                  </div>
                ))}
              </>
            ) : (
              <div className="result">
                <span>Per person</span>
                {format.format(first / 100)}
              </div>
            )}
          </output>
        </section>
      </main>
      <footer>Preview · Calculations stay on this device</footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
