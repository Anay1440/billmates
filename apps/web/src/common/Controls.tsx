import { useState, type ComponentProps } from "react";
import * as S from "@radix-ui/react-select";
import * as C from "@radix-ui/react-checkbox";
import * as P from "@radix-ui/react-popover";
import * as R from "@radix-ui/react-radio-group";
import { CalendarDays, Check, ChevronDown, ChevronUp } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { format, parseISO } from "date-fns";
import "react-day-picker/style.css";

type Field = {
  id?: string;
  "aria-label"?: string;
  className?: string;
  value: string;
  onValueChange: (value: string) => void;
};
export function Select({
  value,
  onValueChange,
  children,
  disabled,
  triggerIcon,
  placeholder = "Choose…",
  required,
  className,
  contentClassName,
  ...props
}: Field & {
  children: React.ReactNode;
  disabled?: boolean;
  required?: boolean;
  triggerIcon?: React.ReactNode;
  placeholder?: string;
  contentClassName?: string;
}) {
  return (
    <S.Root
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      required={required}
    >
      <S.Trigger {...props} className={"bm-select " + className}>
        {triggerIcon ?? (
          <>
            <S.Value placeholder={placeholder} />
            <S.Icon asChild>
              <ChevronDown size={15} />
            </S.Icon>
          </>
        )}
      </S.Trigger>
      <S.Portal>
        <S.Content
          position="popper"
          sideOffset={5}
          collisionPadding={10}
          className={"bm-popup bm-options" + (contentClassName ? " " + contentClassName : "")}
        >
          <S.ScrollUpButton className="flex justify-center">
            <ChevronUp size={16} />
          </S.ScrollUpButton>
          <S.Viewport className="p-1">{children}</S.Viewport>
          <S.ScrollDownButton className="flex justify-center">
            <ChevronDown size={16} />
          </S.ScrollDownButton>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
export function SelectItem({
  children,
  ...props
}: ComponentProps<typeof S.Item>) {
  return (
    <S.Item {...props} className="bm-option">
      <S.ItemText className="min-w-0 flex-1">{children}</S.ItemText>
      <S.ItemIndicator>
        <Check size={16} />
      </S.ItemIndicator>
    </S.Item>
  );
}
export function Checkbox({
  id,
  "aria-label": ariaLabel,
  checked,
  onCheckedChange,
}: {
  id?: string;
  "aria-label"?: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <C.Root
      id={id}
      aria-label={ariaLabel}
      checked={checked}
      onCheckedChange={(next) => onCheckedChange(next === true)}
      className="bm-choice rounded-md"
    >
      <C.Indicator>
        <Check size={14} />
      </C.Indicator>
    </C.Root>
  );
}
export const RadioGroup = R.Root;
export function Radio({ value }: { value: string }) {
  return (
    <R.Item value={value} className="bm-choice rounded-full">
      <R.Indicator className="size-2 rounded-full bg-current" />
    </R.Item>
  );
}
export function DatePicker({
  value,
  onValueChange,
  className,
  optional,
  ...props
}: Field & { optional?: boolean }) {
  const [open, setOpen] = useState(false);
  const day = value ? parseISO(value) : undefined;
  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger type="button" {...props} className={"bm-select " + className}>
        <span>{day ? format(day, "d MMM yyyy") : "Choose date"}</span>
        <CalendarDays size={15} />
      </P.Trigger>
      <P.Portal>
        <P.Content
          sideOffset={6}
          collisionPadding={10}
          className="bm-popup bm-calendar"
          aria-label="Choose date"
        >
          <DayPicker
            mode="single"
            autoFocus
            selected={day}
            defaultMonth={day}
            showOutsideDays
            onSelect={(next) => {
              if (next) onValueChange(format(next, "yyyy-MM-dd"));
              setOpen(false);
            }}
          />
          <div className="flex justify-between border-t border-[var(--bm-border)] mt-2">
            <button
              type="button"
              className="bm-back"
              onClick={() => {
                onValueChange(format(new Date(), "yyyy-MM-dd"));
                setOpen(false);
              }}
            >
              Today
            </button>
            {optional && (
              <button
                type="button"
                className="bm-back"
                onClick={() => {
                  onValueChange("");
                  setOpen(false);
                }}
              >
                Clear date
              </button>
            )}
          </div>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

function formatRangeLabel(from?: Date, to?: Date): string {
  if (!from && !to) return "Any date";
  const currentYear = new Date().getFullYear();
  const fmt = (d: Date, showYear: boolean) =>
    format(d, showYear ? "d MMM yyyy" : "d MMM");
  if (from && to) {
    const showYear =
      from.getFullYear() !== currentYear ||
      to.getFullYear() !== currentYear ||
      from.getFullYear() !== to.getFullYear();
    return `${fmt(from, showYear)} – ${fmt(to, showYear)}`;
  }
  if (from) {
    return `From ${fmt(from, from.getFullYear() !== currentYear)}`;
  }
  return `Until ${fmt(to!, to!.getFullYear() !== currentYear)}`;
}

export function DateRangePicker({
  id,
  "aria-label": ariaLabel,
  className = "",
  from,
  to,
  onRangeChange,
}: {
  id?: string;
  "aria-label"?: string;
  className?: string;
  from: string;
  to: string;
  onRangeChange: (next: { from: string; to: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const fromDate = from ? parseISO(from) : undefined;
  const toDate = to ? parseISO(to) : undefined;
  const selected =
    fromDate || toDate ? { from: fromDate, to: toDate } : undefined;

  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger
        id={id}
        type="button"
        aria-label={ariaLabel}
        className={"bm-select " + className}
      >
        <span className="truncate">{formatRangeLabel(fromDate, toDate)}</span>
        <CalendarDays size={15} className="shrink-0" />
      </P.Trigger>
      <P.Portal>
        <P.Content
          sideOffset={6}
          collisionPadding={10}
          className="bm-popup bm-calendar"
          aria-label="Choose date range"
        >
          <DayPicker
            mode="range"
            autoFocus
            selected={selected}
            defaultMonth={fromDate ?? toDate}
            showOutsideDays
            onSelect={(next) => {
              onRangeChange({
                from: next?.from ? format(next.from, "yyyy-MM-dd") : "",
                to: next?.to ? format(next.to, "yyyy-MM-dd") : "",
              });
            }}
          />
          <div className="mt-2 flex justify-between border-t border-[var(--bm-border)] pt-1">
            <button
              type="button"
              className="bm-back"
              onClick={() => {
                onRangeChange({ from: "", to: "" });
                setOpen(false);
              }}
            >
              Clear range
            </button>
            <button
              type="button"
              className="bm-back font-semibold text-[var(--bm-accent)]"
              onClick={() => setOpen(false)}
            >
              Done
            </button>
          </div>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
