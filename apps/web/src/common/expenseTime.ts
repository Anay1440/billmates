import { format, isValid, parseISO } from "date-fns";

const localPattern = "yyyy-MM-dd'T'HH:mm";
export function localExpenseTime(value: string) {
  const date = parseISO(value);
  return isValid(date) ? format(date, localPattern) : "";
}

export function expenseTimestamp(local: string, original?: string) {
  // Keep seconds and the original UTC offset, including repeated hours at DST transitions.
  if (original && localExpenseTime(original) === local) return original;
  const date = parseISO(local);
  if (!isValid(date) || format(date, localPattern) !== local) return null;
  return date.toISOString();
}

export function displayExpenseTime(value: string, full = false) {
  const date = parseISO(value);
  if (!isValid(date)) return value;
  const showYear = full || date.getFullYear() !== new Date().getFullYear();
  return (
    format(date, showYear ? "d MMM yyyy" : "d MMM") +
    (value.includes("T") ? " · " + format(date, "HH:mm") : "")
  );
}
