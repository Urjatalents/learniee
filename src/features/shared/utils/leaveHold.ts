/**
 * Patch 10 — a class held for the parent's new date after approved teacher
 * leave (hand-picked-dates cycles). Pure.
 *
 * The parent picks any free date, at the SAME time of day the class had, on
 * or before the cycle's last allowed day (day 45). While the class waits the
 * parent gets reminders; Admin is flagged once time is nearly up. A class
 * nobody picked a date for becomes EXCUSED (leave: no strike, not counted,
 * not forfeited) and the normal make-up search runs.
 */

/** Days left to pick at which a reminder is sent (largest first). */
export const LEAVE_HOLD_REMINDER_DAYS = [14, 7, 3, 1] as const;

/** From this reminder tier on, Admin is flagged too (3 days left). */
export const LEAVE_HOLD_ADMIN_TIER = 3;

/**
 * The reminder tier reached with `daysLeft` days to go (0 = the last day):
 * 0 = none yet, 1 = 14 days left, 2 = 7, 3 = 3, 4 = 1. Only the highest tier
 * reached is ever sent, so a class held late gets one reminder, not four.
 */
export function leaveHoldReminderTier(daysLeft: number): number {
  return LEAVE_HOLD_REMINDER_DAYS.filter((days) => daysLeft <= days).length;
}

/** True for a class held for the parent's new date because of teacher leave. */
export function isLeaveHold(session: {
  status: string;
  heldForLeaveAt: Date | string | null;
}): boolean {
  return session.status === "PENDING_RESCHEDULE" && session.heldForLeaveAt !== null;
}
