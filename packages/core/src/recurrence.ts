export type RecurrenceFrequency = "daily" | "weekly" | "monthly" | "yearly";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function daysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function parseIsoDateParts(
  dateStr: string,
): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    !Number.isInteger(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month)
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidIsoDate(dateStr: string): boolean {
  return parseIsoDateParts(dateStr) !== null;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function formatUtcParts(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Compute occurrence `occurrenceIndex` (0-based) from `anchorDate` (`YYYY-MM-DD`).
 * Preserves the original day-of-month anchor across shorter months (e.g. Jan 31 -> Feb 28/29 -> Mar 31).
 */
export function computeOccurrenceDate(
  anchorDate: string,
  frequency: RecurrenceFrequency,
  occurrenceIndex: number,
): string {
  const parts = parseIsoDateParts(anchorDate);
  if (!parts) {
    throw new RangeError(`Invalid anchor date: ${anchorDate}`);
  }
  if (!Number.isSafeInteger(occurrenceIndex) || occurrenceIndex < 0) {
    throw new RangeError("Occurrence index must be a non-negative integer.");
  }
  if (occurrenceIndex === 0) {
    return formatUtcParts(parts.year, parts.month, parts.day);
  }

  if (frequency === "daily") {
    const dt = new Date(
      Date.UTC(parts.year, parts.month - 1, parts.day + occurrenceIndex),
    );
    return formatUtcParts(
      dt.getUTCFullYear(),
      dt.getUTCMonth() + 1,
      dt.getUTCDate(),
    );
  }

  if (frequency === "weekly") {
    const dt = new Date(
      Date.UTC(parts.year, parts.month - 1, parts.day + occurrenceIndex * 7),
    );
    return formatUtcParts(
      dt.getUTCFullYear(),
      dt.getUTCMonth() + 1,
      dt.getUTCDate(),
    );
  }

  if (frequency === "monthly") {
    const totalMonths = parts.year * 12 + (parts.month - 1) + occurrenceIndex;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = (totalMonths % 12) + 1;
    const targetDay = Math.min(parts.day, daysInMonth(targetYear, targetMonth));
    return formatUtcParts(targetYear, targetMonth, targetDay);
  }

  const targetYear = parts.year + occurrenceIndex;
  const targetDay = Math.min(parts.day, daysInMonth(targetYear, parts.month));
  return formatUtcParts(targetYear, parts.month, targetDay);
}

function getZonedDateTimeParts(
  utcMs: number,
  timeZone: string,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const partMap: Record<string, number> = {};
  for (const part of formatter.formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") {
      partMap[part.type] = Number(part.value);
    }
  }
  const hour = partMap.hour === 24 ? 0 : (partMap.hour ?? 0);
  return {
    year: partMap.year ?? 1970,
    month: partMap.month ?? 1,
    day: partMap.day ?? 1,
    hour,
    minute: partMap.minute ?? 0,
    second: partMap.second ?? 0,
  };
}

/**
 * Convert a local calendar date (`YYYY-MM-DD`) in `timeZone` at the given local wall-clock
 * hour/minute into an exact UTC ISO-8601 timestamp.
 */
export function localDateToRunAtIso(
  localDate: string,
  timeZone: string,
  hour = 9,
  minute = 0,
): string {
  const parts = parseIsoDateParts(localDate);
  if (!parts) {
    throw new RangeError(`Invalid local date: ${localDate}`);
  }
  if (!isValidTimeZone(timeZone)) {
    throw new RangeError(`Invalid time zone: ${timeZone}`);
  }

  const targetUtcLike = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    hour,
    minute,
    0,
  );
  let candidate = targetUtcLike;
  for (let i = 0; i < 3; i += 1) {
    const observed = getZonedDateTimeParts(candidate, timeZone);
    const observedUtcLike = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second,
    );
    const diff = targetUtcLike - observedUtcLike;
    if (diff === 0) break;
    candidate += diff;
  }
  return new Date(candidate).toISOString();
}

export function getTodayInTimeZone(
  timeZone: string,
  now: Date = new Date(),
): string {
  if (!isValidTimeZone(timeZone)) {
    throw new RangeError(`Invalid time zone: ${timeZone}`);
  }
  const parts = getZonedDateTimeParts(now.getTime(), timeZone);
  return formatUtcParts(parts.year, parts.month, parts.day);
}

/**
 * Find the next occurrence whose local date is strictly after `afterLocalDate` (or today in `timeZone`)
 * and does not exceed `endDate`. Returns null if no future occurrence remains.
 */
export function findNextFutureOccurrence(args: {
  readonly anchorDate: string;
  readonly frequency: RecurrenceFrequency;
  readonly timeZone: string;
  readonly endDate?: string | null;
  readonly startIndex?: number;
  readonly afterLocalDate?: string;
  readonly now?: Date;
}): {
  readonly occurrenceIndex: number;
  readonly date: string;
  readonly runAtIso: string;
} | null {
  const startIndex = args.startIndex ?? 0;
  const referenceDate =
    args.afterLocalDate ?? getTodayInTimeZone(args.timeZone, args.now ?? new Date());

  // Jump close to the reference date for high-frequency schedules so iteration stays O(1).
  let idx = startIndex;
  const anchorParts = parseIsoDateParts(args.anchorDate);
  const refParts = parseIsoDateParts(referenceDate);
  if (anchorParts && refParts && referenceDate > args.anchorDate) {
    const anchorMs = Date.UTC(
      anchorParts.year,
      anchorParts.month - 1,
      anchorParts.day,
    );
    const refMs = Date.UTC(refParts.year, refParts.month - 1, refParts.day);
    const diffDays = Math.floor((refMs - anchorMs) / 86_400_000);
    if (args.frequency === "daily") {
      idx = Math.max(startIndex, diffDays);
    } else if (args.frequency === "weekly") {
      idx = Math.max(startIndex, Math.floor(diffDays / 7));
    } else if (args.frequency === "monthly") {
      const monthDiff =
        (refParts.year - anchorParts.year) * 12 +
        (refParts.month - anchorParts.month);
      idx = Math.max(startIndex, monthDiff - 1);
    } else {
      idx = Math.max(startIndex, refParts.year - anchorParts.year - 1);
    }
  }

  for (let steps = 0; steps < 10_000; steps += 1) {
    const date = computeOccurrenceDate(args.anchorDate, args.frequency, idx);
    if (args.endDate && date > args.endDate) {
      return null;
    }
    if (date > referenceDate) {
      return {
        occurrenceIndex: idx,
        date,
        runAtIso: localDateToRunAtIso(date, args.timeZone),
      };
    }
    idx += 1;
  }

  return null;
}
