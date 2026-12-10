import {
    COUNTED_SESSION_STATUSES,
    type SessionFollowUpPlan
} from "@/features/shared/utils/sessionOutcome";
import type { ParentNoShowResult } from "@/features/shared/server/parentNoShow/hold";
import type { NobodyShowsResult } from "@/features/shared/server/parentNoShow/nobodyShows";
import {
    Prisma
} from "@prisma/client";
import "server-only";

/**
 * Follow-ups after a cycle session reaches a final outcome (Part 1C):
 *
 *   teacher no-show   make-up + strike + Admin alert
 *   nobody joined     make-up (group); Individual class: held for a new date
 *                     or cancelled, no make-up (Patch 6C)
 *   teacher cancel    make-up + strike
 *   student no-show   notice to the parent; first time in a cycle, strike
 *                     and the class is held for a new date (Patch 6B)
 *
 * Each follow-up happens ONCE. The whole database side (claim,
 * make-up, strike) runs in one transaction that starts by setting
 * `ClassSession.followUpAppliedAt` with a conditional update — the
 * request that wins that update does the work, every other request
 * (a repeat, a concurrent trigger, the sweep) finds it already set and
 * does nothing. Make-ups and strikes are also unique per session in
 * the database, so even a bug here could not create a second one.
 * Notifications go out after commit, from the winner only.
 *
 * A session with no make-up that fits inside the cycle's 45 days
 * simply stays uncounted; it is forfeited when the cycle closes.
 *
 * Triggered from the same three places as `resolveSession` (the End
 * tap / cancel, a read after the end time, the sweep) — the sweep
 * calls `repairPendingFollowUps` for anything a request left behind.
 * Never throws: the outcome is already saved.
 */

/** Rolls the transaction back so the sweep retries the whole follow-up later. */
export class FollowUpRetryLater extends Error {}
export const COUNTED = COUNTED_SESSION_STATUSES as readonly string[];
/** Patch 12: strikes in one cycle reached the repeat-strike threshold. */
export interface RepeatStrikeHit {
  kind: "TEACHER" | "PARENT";
  count: number;
}
export interface AppliedFollowUp {
  plan: SessionFollowUpPlan;
  makeupStartsAt: Date | null;
  makeupWanted: boolean;
  strikeRecorded: boolean;
  makeupSessionId: string | null;
  /** Patch 6B: set for a student no-show only. */
  parentNoShow: ParentNoShowResult | null;
  /** Patch 6C: set for an Individual "nobody joined" class (HELD / CANCELLED), else NOT_APPLICABLE. */
  nobodyShows: NobodyShowsResult;
  /** Patch 12: set only when this follow-up pushed a cycle to the repeat-strike threshold. */
  repeatStrike: RepeatStrikeHit | null;
}
export type FollowUpSession = Prisma.ClassSessionGetPayload<{
  include: {
    enrollment: {
      select: {
        isLegacy: true;
        scheduleDays: true;
        scheduleTime: true;
        sessionLengthMinutes: true;
        // Group classes: a group class is found from the course + start.
        courseId: true;
        course: { select: { type: true } };
      };
    };
    cycle: { select: { id: true; startDate: true; status: true; extendedDeadline: true } };
  };
}>;
