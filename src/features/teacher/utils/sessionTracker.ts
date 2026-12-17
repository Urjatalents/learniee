import {
  addTally,
  emptyTally,
  hasTimes,
  pickCurrentCycle,
  slotState,
  tallyCycle,
  upcomingSessions,
  withoutReplaced,
  type CycleInput,
  type SessionInput,
  type SlotState,
  type TimedSession,
} from "@/features/parent/utils/classProgress";
import type { TeacherUpcomingSlot } from "@/features/teacher/types/myClasses";

const UPCOMING_LIMIT = 1;

/** When students of a group differ on one class, the most advanced state wins. */
const STATE_RANK: Record<SlotState, number> = {
  done: 4,
  toGo: 3,
  onHold: 2,
  inReview: 1,
  cancelled: 0,
};

export interface TrackerEnrollment {
  status: string;
  studentName: string;
  cycles: CycleInput[];
  sessions: SessionInput[];
}

/**
 * One course's session tally and next class. Uses each student's current
 * cycle. In a group, students who share a start time are in one class, so it
 * is counted and listed once.
 */
export function buildSessionTracker(
  enrollments: TrackerEnrollment[],
  isGroup: boolean,
  now: Date,
) {
  const active = enrollments.filter((e) => e.status === "ACTIVE");
  const counted = active.length > 0 ? active : enrollments.filter((e) => e.status === "COMPLETED");

  let tally = emptyTally();
  let planned = 0;
  const groupSlots = new Map<number, { state: SlotState; students: number }>(); // by start time

  for (const enrollment of counted) {
    const cycle = pickCurrentCycle(enrollment.cycles);
    if (!cycle) continue;

    if (!isGroup) {
      tally = addTally(tally, tallyCycle(cycle, enrollment.sessions));
      continue;
    }

    planned = Math.max(planned, cycle.sessionCount);
    const inCycle = enrollment.sessions.filter(hasTimes).filter((s) => s.cycleId === cycle.id);

    for (const s of withoutReplaced(inCycle)) {
      const key = s.startsAt.getTime();
      const state = slotState(s.status, cycle.status === "CLOSED");
      const slot = groupSlots.get(key);

      if (!slot) {
        groupSlots.set(key, { state, students: 1 });
        continue;
      }

      slot.students += 1;
      if (STATE_RANK[state] > STATE_RANK[slot.state]) slot.state = state;
    }
  }

  if (isGroup) {
    // One student's own new date must not add a class to the group: keep the
    // times most students share, up to the number of classes in the cycle.
    const kept = [...groupSlots.entries()]
      .sort(([timeA, a], [timeB, b]) => b.students - a.students || timeA - timeB)
      .slice(0, planned);

    tally = { ...emptyTally(), total: planned };
    for (const [, slot] of kept) tally[slot.state] += 1;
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
    tally,
    upcoming: [...slots.values()].slice(0, UPCOMING_LIMIT),
  };
}
