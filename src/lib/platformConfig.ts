/**
 * Platform-wide scheduling config (Part 1A of the cycle/session
 * rework, Sep 2026). Single source of truth for every session-related
 * number and for the one timezone the platform schedules in — Parts
 * 1B onward (join window, attendance, cancellation, disputes,
 * completion) read from here instead of hardcoding their own copies.
 *
 * Pure constants, no `server-only` — the booking screen reads
 * `SESSION_POLICY.minSessionsPerCycle` on the client too.
 */

/**
 * The one fixed timezone every class time is interpreted in
 * ("16:00" on a `ClassSession` means 16:00 IST), independent of the
 * server's own timezone or the viewer's browser. IST is assumed —
 * confirm; if it's ever different, change these two constants only.
 *
 * India has no daylight saving, so a fixed UTC offset is exact and
 * needs no timezone database. If a zone with DST is ever chosen,
 * `platformTime.ts` must switch to `Intl`-based conversion.
 */
export const PLATFORM_TIMEZONE = "Asia/Kolkata";
export const PLATFORM_UTC_OFFSET_MINUTES = 5 * 60 + 30;

/**
 * Teacher interview Meet room. The link unlocks `joinOpensMinutesBefore`
 * before the scheduled time (same lead as a class) and locks again
 * `joinClosesMinutesAfter` after it. `assumedLengthMinutes` is only used to
 * spread rooms over the organizer accounts.
 */
export const INTERVIEW_POLICY = {
  joinOpensMinutesBefore: 10,
  joinClosesMinutesAfter: 120,
  assumedLengthMinutes: 60,
} as const;

/**
 * Free / paid demo Meet room. The link unlocks `joinOpensMinutesBefore`
 * before the demo and locks `joinClosesMinutesAfterEnd` after its scheduled
 * end (the course's lecture length). `assumedLengthMinutes` is only used to
 * spread rooms over the organizer accounts.
 */
export const DEMO_POLICY = {
  joinOpensMinutesBefore: 10,
  joinClosesMinutesAfterEnd: 30,
  assumedLengthMinutes: 60,
} as const;

export const SESSION_POLICY = {
  /** Join opens this many minutes before a session starts. */
  joinOpensMinutesBefore: 10,
  /** Grace period (minutes) after the start time. */
  graceMinutes: 10,
  /** Minimum overlap (% of the session length) for it to count as held. */
  minOverlapPercent: 50,
  /** Minimum notice (hours) to cancel/reschedule a session. */
  cancelNoticeHours: 4,
  /** Phase 1.4: most times one class can be moved by an approved reschedule. */
  maxReschedulesPerSession: 2,
  /**
   * Patch 12: strikes in ONE cycle at which the repeat-strike rule fires
   * (Admin alert + warning to the teacher / parent). Waived strikes don't count.
   */
  repeatStrikeThreshold: 2,
  /** Patch 7: longest single teacher leave, counting both end days (7 = a week). */
  maxLeaveDays: 7,
  /** Phase 1.6: leave starting within this many hours of being submitted is flagged to Admin. */
  emergencyLeaveHours: 24,
  /**
   * Phase 2.2: an excused class (approved leave, no free slot) may be
   * made up after day 45, up to this many days after the later of day 45
   * and the end of the leave. Applies only to make-ups of excused classes.
   */
  excusedMakeupExtensionDays: 30,
  /**
   * Phase 2.5: legacy (non-cycle) sessions get the same notice rule as
   * cycle sessions (`cancelNoticeHours`) for reschedule proposals and
   * approvals. Set to false to leave legacy sessions uncapped (06 #39).
   */
  enforceLegacyRescheduleNotice: true,
  /** How long (hours) after a session a dispute can be raised. */
  disputeWindowHours: 48,
  /** Days a cycle has to be completed. */
  completionWindowDays: 45,
  /** Minimum sessions a cycle must contain to be bookable. */
  minSessionsPerCycle: 4,
  /** Weekly plan: a 7-day cycle only needs one class. */
  minSessionsPerWeeklyCycle: 1,
  /**
   * Part 2B: a cycle-model Enrollment's Renew action opens this many
   * days before the current cycle's `endDate` (inclusive) and stays
   * open until a next cycle exists or the Enrollment completes.
   */
  renewalWindowDays: 7,
  /**
   * How long (minutes) after a session's scheduled end the sweep
   * (`/api/cron/resolve-sessions`) picks up any session nothing else
   * has resolved yet. Ending a session and reading one after its end
   * time both resolve it immediately; the sweep is only the backstop.
   */
  sweepDelayMinutes: 15,
} as const;

/**
 * Paid enrollments waiting for an answer. When one is refunded to the Wallet
 * automatically ("timeout"), see `enrollmentApproval/timeout.ts`.
 */
export const ENROLLMENT_APPROVAL_POLICY = {
  /**
   * A paid enrollment still waiting on the Teacher, or on the Parent to
   * reconfirm a Teacher's change, this many days after its last update is
   * refunded in full to the Parent's Wallet and cancelled.
   */
  timeoutDays: 7,
} as const;

/**
 * Date/time change (Dec 2026). The Teacher taps "Discuss a change", then has
 * `teacherHours` to submit one new date and time; the Parent then has
 * `parentHours` to Accept or Decline. Past either deadline the enrollment is
 * cancelled and refunded in full to the Parent's Wallet
 * (`enrollmentApproval/timeout.ts`, swept every 15 minutes).
 */
export const ENROLLMENT_CHANGE_POLICY = {
  teacherHours: 48,
  parentHours: 48,
} as const;

/**
 * Fallback session length (minutes) when a Course has no usable
 * `duration` (the field is optional free text — see
 * `parseSessionLengthMinutes`). Flagged assumption: confirm 60.
 */
export const DEFAULT_SESSION_LENGTH_MINUTES = 60;
