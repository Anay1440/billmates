import { DatePicker, Select, SelectItem } from "../common/Controls";
import type { AddExpenseSheetModel } from "./useAddExpenseSheetModel";

export function ExpenseMetadata({ model }: { model: AddExpenseSheetModel }) {
  const {
    expenseDate,
    setExpenseDate,
    category,
    setCategory,
    customCategoryInput,
    setCustomCategoryInput,
    tagsInput,
    setTagsInput,
    repeatEnabled,
    allCategoryOptions,
  } = model;
  return (
    <div className="space-y-4">
      {!repeatEnabled && (
        <>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="sheet-date" className="shrink-0 text-sm font-medium text-[var(--bm-text-muted)]">
              Date
            </label>
            <DatePicker
              id="sheet-date"
              value={expenseDate.slice(0, 10)}
              onValueChange={(day) => setExpenseDate(day + expenseDate.slice(10))}
              className="w-52 max-w-[65%] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)]"
            />
          </div>

          <div
            role="group"
            aria-labelledby="sheet-time-label"
            className="flex items-center justify-between gap-3"
          >
            <span id="sheet-time-label" className="shrink-0 text-sm font-medium text-[var(--bm-text-muted)]">
              Time
            </span>
            <div className="flex items-center gap-2">
              {(["Hour", "Minute"] as const).map((unit, index) => (
                <div key={unit} className="flex items-center gap-2">
                  {index === 1 && <span aria-hidden="true">:</span>}
                  <Select
                    aria-label={unit}
                    value={index === 0 ? expenseDate.slice(11, 13) : expenseDate.slice(14, 16)}
                    onValueChange={(part) =>
                      setExpenseDate((old) =>
                        index === 0 ? old.slice(0, 11) + part + old.slice(13) : old.slice(0, 14) + part,
                      )
                    }
                    className="w-20 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 text-sm tabular-nums"
                  >
                    {Array.from({ length: index === 0 ? 24 : 60 }, (_, i) => String(i).padStart(2, "0")).map(
                      (part) => (
                        <SelectItem key={part} value={part}>
                          {part}
                        </SelectItem>
                      ),
                    )}
                  </Select>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor="sheet-category"
            className="shrink-0 text-sm font-medium text-[var(--bm-text-muted)]"
          >
            Category
          </label>
          <Select
            id="sheet-category"
            value={allCategoryOptions.includes(category) ? category : "__custom__"}
            onValueChange={(next) => setCategory(next)}
            className="w-52 max-w-[65%] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)]"
          >
            {allCategoryOptions.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat}
              </SelectItem>
            ))}
            <SelectItem value="__custom__">+ Custom category…</SelectItem>
          </Select>
        </div>
        {category === "__custom__" || !allCategoryOptions.includes(category) ? (
          <input
            autoComplete="off"
            type="search"
            aria-label="Custom category name"
            maxLength={40}
            value={category === "__custom__" ? customCategoryInput : category}
            onChange={(e) => {
              setCategory("__custom__");
              setCustomCategoryInput(e.target.value);
            }}
            placeholder="e.g. Specialty Coffee"
            className="w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-sm text-[var(--bm-text)]"
          />
        ) : null}
      </div>

      <div>
        <label htmlFor="sheet-tags" className="block text-sm font-medium text-[var(--bm-text-muted)]">
          Tags (comma separated)
        </label>
        <input
          autoComplete="off"
          id="sheet-tags"
          type="search"
          value={tagsInput}
          onChange={(e) => setTagsInput(e.target.value)}
          placeholder="morning, work"
          className="mt-1.5 w-full rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)]"
        />
      </div>
    </div>
  );
}
