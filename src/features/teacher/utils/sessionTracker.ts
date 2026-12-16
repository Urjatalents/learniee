import {
  hasTimes,
  pickCurrentCycle,
  upcomingSessions,
  type CycleInput,
  type SessionInput,
  type TimedSession,
} from "@/features/parent/utils/classProgress";
import type { SessionStatusValue } from "@/features/shared/utils/sessionOutcome";
import type { TeacherUpcomingSlot } from "@/features/teacher/types/myClasses";

const UPCOMING_LIMIT = 1;

/** Statuses that keep a group slot in the total (cancelled ones are replaced by make-ups). */
const LIVE_SLOT: SessionStatusValue[] = [
  "SCHEDULED",
  "COMPLETED",
  "STUDENT_NO_SHOW",
  "NEEDS_REVIEW",
  "PENDING_RESCHEDULE",
  "MISSED",
];
const HELD: SessionStatusValue[] = ["COMPLETED", "STUDENT_NO_SHOW"];

export interface TrackerEnrollment {
  status: string;
  studentName: string;
  cycles: CycleInput[];
  sessions: SessionInput[];
}

/**
 * One course's "done of total" count and next class, added up by the
 * overview above the class list. Uses each
 * student's current cycle. In a group, students who share a start time are in
 * one class, so it is counted and listed once.
 */
export function buildSessionTracker(
  enrollments: TrackerEnrollment[],
  isGroup: boolean,
  now: Date,
) {
  const active = enrollments.filter((e) => e.status === "ACTIVE");
  const counted = active.length > 0 ? active : enrollments.filter((e) => e.status === "COMPLETED");

  let completedSessions = 0;
  let totalSessions = 0;
  const groupSlots = new Map<number, boolean>(); // start time -> held

  for (const enrollment of counted) {
    const cycle = pickCurrentCycle(enrollment.cycles);
    if (!cycle) continue;

    const inCycle = enrollment.sessions.filter(hasTimes).filter((s) => s.cycleId === cycle.id);

    if (isGroup) {
      for (const s of inCycle) {
        if (!LIVE_SLOT.includes(s.status)) continue;
        const key = s.startsAt.getTime();
        groupSlots.set(key, (groupSlots.get(key) ?? false) || HELD.includes(s.status));
      }
    } else {
      // Same rule as the parent's progress bar (paid-for outcomes count).
      totalSessions += cycle.sessionCount;
      completedSessions += Math.min(
        cycle.sessionCount,
        inCycle.filter((s) => HELD.includes(s.status) || s.status === "CANCELLED_LATE").length,
      );
    }
  }

  if (isGroup) {
    totalSessions = groupSlots.size;
    completedSessions = [...groupSlots.values()].filter(Boolean).length;
  }

  const rows: { session: TimedSession; studentName: string }[] = active.flatMap((e) =>
    upcomingSessions(e.sessions.filter(hasTimes), now).map((session) => ({
      session,
      studentName: e.studentName,
    })),
  );
  rows.sort((a, b) => a.session.startsAt.getTime() - b.session.startsAt.getTime());

  const slots = new Map<string, TeacherUpcomingSlot>();

  for (const { session, studentName } of rows) {
    const key = isGroup ? String(session.startsAt.getTime()) : session.id;
    const existing = slots.get(key);

    if (existing) {
      existing.studentCount += 1;
      continue;
    }

    slots.set(key, {
      sessionId: session.id,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      studentName: isGroup ? null : studentName,
      studentCount: 1,
    });
  }

  return {
    completedSessions,
    totalSessions,
    upcoming: [...slots.values()].slice(0, UPCOMING_LIMIT),
  };
}
