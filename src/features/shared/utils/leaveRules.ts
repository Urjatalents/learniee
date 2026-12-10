import { SESSION_POLICY } from "@/lib/platformConfig";
import {
  dateToCalendarDate,
  daysBetween,
  platformWallClockToUtc,
  type CalendarDate,
} from "@/lib/platformTime";

/**
 * Phase 1.6: a leave that starts less than `emergencyLeaveHours`
 * after it was submitted is allowed but flagged to Admin. Pure and
 * derived from the two stored dates, so nothing extra is saved and
 * the flag can be computed for old rows too.
 *
 * `startDate` is the saved leave start (UTC midnight of a platform
 * calendar date); the leave is taken to begin at 00:00 platform time
 * on that date.
 */
export function isEmergencyLeave(startDate: Date, submittedAt: Date): boolean {
  const leaveBegins = platformWallClockToUtc(dateToCalendarDate(startDate), "00:00");

  return (
    leaveBegins.getTime() - submittedAt.getTime() <
    SESSION_POLICY.emergencyLeaveHours * 3_600_000
  );
}

/** Patch 7: days a leave covers, counting both the first and the last day. */
export function leaveLengthDays(start: CalendarDate, end: CalendarDate): number {
  return daysBetween(start, end) + 1;
}

/** Patch 7: true when the leave is longer than `maxLeaveDays`. */
export function isLeaveTooLong(start: CalendarDate, end: CalendarDate): boolean {
  return leaveLengthDays(start, end) > SESSION_POLICY.maxLeaveDays;
}
