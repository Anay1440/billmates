import { describe, expect, it } from "vitest";
import {
  computeOccurrenceDate,
  findNextFutureOccurrence,
  localDateToRunAtIso,
} from "../../packages/core/src";
import {
  addCommentInputSchema,
  createAttachmentUploadInputSchema,
  createScheduleInputSchema,
  deleteAccountInputSchema,
  registerPushDeviceInputSchema,
} from "../../packages/schemas/src";

describe("Phase 5 recurrence math & schemas", () => {
  it("preserves monthly day-of-month anchors across short and leap months", () => {
    // Jan 31 -> Feb 28 (non-leap) -> Mar 31 -> Apr 30 -> May 31
    expect(computeOccurrenceDate("2026-01-31", "monthly", 0)).toBe("2026-01-31");
    expect(computeOccurrenceDate("2026-01-31", "monthly", 1)).toBe("2026-02-28");
    expect(computeOccurrenceDate("2026-01-31", "monthly", 2)).toBe("2026-03-31");
    expect(computeOccurrenceDate("2026-01-31", "monthly", 3)).toBe("2026-04-30");
    expect(computeOccurrenceDate("2026-01-31", "monthly", 4)).toBe("2026-05-31");

    // Leap year Feb 29
    expect(computeOccurrenceDate("2024-01-31", "monthly", 1)).toBe("2024-02-29");
    expect(computeOccurrenceDate("2024-01-31", "monthly", 2)).toBe("2024-03-31");

    // Yearly Feb 29 leap anchor
    expect(computeOccurrenceDate("2024-02-29", "yearly", 1)).toBe("2025-02-28");
    expect(computeOccurrenceDate("2024-02-29", "yearly", 4)).toBe("2028-02-29");
  });

  it("computes daily and weekly occurrences deterministically", () => {
    expect(computeOccurrenceDate("2026-03-28", "daily", 4)).toBe("2026-04-01");
    expect(computeOccurrenceDate("2026-03-28", "weekly", 2)).toBe("2026-04-11");
  });

  it("converts local calendar dates in IANA time zones to exact UTC instants", () => {
    // Asia/Kolkata is UTC+05:30 -> 09:00 IST is 03:30 UTC
    expect(localDateToRunAtIso("2026-06-15", "Asia/Kolkata")).toBe(
      "2026-06-15T03:30:00.000Z",
    );
    // America/New_York in January (EST UTC-5) -> 09:00 EST is 14:00 UTC
    expect(localDateToRunAtIso("2026-01-15", "America/New_York")).toBe(
      "2026-01-15T14:00:00.000Z",
    );
    // America/New_York in July (EDT UTC-4) -> 09:00 EDT is 13:00 UTC
    expect(localDateToRunAtIso("2026-07-15", "America/New_York")).toBe(
      "2026-07-15T13:00:00.000Z",
    );
  });

  it("skips archived/past dates to the next future occurrence on unarchive", () => {
    const next = findNextFutureOccurrence({
      anchorDate: "2026-01-31",
      frequency: "monthly",
      timeZone: "UTC",
      endDate: "2026-06-30",
      startIndex: 1,
      afterLocalDate: "2026-04-10",
    });
    expect(next).toEqual({
      occurrenceIndex: 3,
      date: "2026-04-30",
      runAtIso: "2026-04-30T09:00:00.000Z",
    });

    const ended = findNextFutureOccurrence({
      anchorDate: "2026-01-31",
      frequency: "monthly",
      timeZone: "UTC",
      endDate: "2026-04-01",
      startIndex: 1,
      afterLocalDate: "2026-04-10",
    });
    expect(ended).toBeNull();
  });

  it("validates Phase 5 schedule, comment, attachment, push and deletion schemas", () => {
    expect(
      createScheduleInputSchema.safeParse({
        scopeType: "group",
        groupId: "g1",
        description: "Rent",
        amountMinor: 150000,
        frequency: "monthly",
        firstDate: "2026-05-01",
        timeZone: "Asia/Kolkata",
        retryKey: "rk-1",
      }).success,
    ).toBe(true);

    expect(
      addCommentInputSchema.safeParse({
        expenseId: "e1",
        body: "   ",
      }).success,
    ).toBe(false);

    expect(
      createAttachmentUploadInputSchema.safeParse({
        expenseId: "e1",
        fileName: "receipt.pdf",
        contentType: "application/pdf",
        sizeBytes: 1024,
        uploadId: "up-1",
      }).success,
    ).toBe(true);

    expect(
      createAttachmentUploadInputSchema.safeParse({
        expenseId: "e1",
        fileName: "script.exe",
        contentType: "application/octet-stream",
        sizeBytes: 1024,
        uploadId: "up-2",
      }).success,
    ).toBe(false);

    expect(
      registerPushDeviceInputSchema.safeParse({
        deviceId: "dev1",
        token: "tok123",
      }).success,
    ).toBe(true);

    expect(
      deleteAccountInputSchema.safeParse({ confirmationText: "delete" }).success,
    ).toBe(false);
    expect(
      deleteAccountInputSchema.safeParse({ confirmationText: "DELETE" }).success,
    ).toBe(true);
  });
});
