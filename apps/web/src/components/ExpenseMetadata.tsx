import { Plus } from "lucide-react";
import { DatePicker, Select, SelectItem } from "../common/Controls";
import { ExpenseIcon } from "../common/ExpenseIcon";
import { TimePicker } from "../common/TimePicker";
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

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="sheet-time"
              className="shrink-0 text-sm font-medium text-[var(--bm-text-muted)]"
            >
              Time
            </label>
            <TimePicker
              id="sheet-time"
              value={expenseDate.slice(11, 16)}
              onValueChange={(time) =>
                setExpenseDate((old) => old.slice(0, 11) + time + old.slice(16))
              }
              className="w-52 max-w-[65%] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)]"
            />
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
            onValueChange={(next) => {
              model.setCategoryManual(true);
              setCategory(next);
            }}
            className="w-52 max-w-[65%] rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2.5 text-sm text-[var(--bm-text)]"
          >
            {allCategoryOptions.map((cat) => (
              <SelectItem key={cat} value={cat}>
                <span className="inline-flex min-w-0 items-center gap-2">
                  <ExpenseIcon description="" category={cat} compact />
                  <span className="truncate">{cat}</span>
                </span>
              </SelectItem>
            ))}
            <SelectItem value="__custom__">
              <span className="inline-flex min-w-0 items-center gap-2">
                <Plus size={17} strokeWidth={1.85} aria-hidden="true" className="shrink-0 text-[var(--bm-accent)]" />
                <span className="truncate">Custom category…</span>
              </span>
            </SelectItem>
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
              model.setCategoryManual(true);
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
